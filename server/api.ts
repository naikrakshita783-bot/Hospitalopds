import express, { type Request, type Response } from 'express';
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  extractToken,
  hashPassword,
  loadUserByToken,
  requireAuth,
  requireRole,
  setSessionCookie,
  verifyMutationOrigin,
  verifyPassword,
} from './auth.ts';
import {
  generateBillNumber,
  generatePatientCode,
  getDb,
  getTodayISO,
} from './db.ts';

export const apiRouter = express.Router();

apiRouter.use(verifyMutationOrigin);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanDigits(val: unknown): string {
  return String(val ?? '').replace(/\D/g, '');
}

function safeStr(val: unknown, maxLen = 240): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email) && email.length <= 160;
}

function isValidMobile(mobile: string): boolean {
  const digits = cleanDigits(mobile);
  return digits.length >= 10 && digits.length <= 15;
}

function parseMedicinesJson(raw: unknown): Array<{ name: string; dosage: string; duration: string }> {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((m) => ({
      name: safeStr(m?.name, 120),
      dosage: safeStr(m?.dosage, 120),
      duration: safeStr(m?.duration, 60),
    }));
  } catch {
    return [];
  }
}

function formatPrescription(row: Record<string, unknown>) {
  return {
    ...row,
    medicines: parseMedicinesJson(row.medicines_json),
  };
}

function getDoctorAssignedPatientCheck(doctorId: number, patientId: number): boolean {
  const db = getDb();
  const hit = db
    .prepare(
      `SELECT 1 AS ok WHERE
        EXISTS (SELECT 1 FROM appointments WHERE doctor_id = ? AND patient_id = ?) OR
        EXISTS (SELECT 1 FROM tokens WHERE doctor_id = ? AND patient_id = ?) OR
        EXISTS (SELECT 1 FROM prescriptions WHERE doctor_id = ? AND patient_id = ?)`
    )
    .get(doctorId, patientId, doctorId, patientId, doctorId, patientId);
  return Boolean(hit);
}

function getHospitalSettingsRow() {
  const db = getDb();
  return db.prepare('SELECT * FROM hospital_settings WHERE id = 1').get();
}

// ============================================================
// PUBLIC ENDPOINTS (No patient PII or staff credentials)
// ============================================================

apiRouter.get('/public/hospital', (_req: Request, res: Response) => {
  const db = getDb();
  const settings = getHospitalSettingsRow();
  const departments = db
    .prepare('SELECT id, name, description, floor, default_fee FROM departments ORDER BY id ASC')
    .all();
  const doctors = db
    .prepare(
      `SELECT d.id, d.name, d.department_id, dept.name AS department_name,
              d.qualification, d.experience_years, d.room_number, d.fees, d.timing,
              d.status, d.avatar_key
       FROM doctors d
       JOIN departments dept ON dept.id = d.department_id
       ORDER BY CASE WHEN d.status = 'Available' THEN 0 ELSE 1 END, d.id ASC`
    )
    .all();

  const statsRow = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM doctors WHERE status = 'Available') AS available_doctors,
        (SELECT COUNT(*) FROM departments) AS total_departments`
    )
    .get();

  res.json({ hospital: settings, departments, doctors, stats: statsRow });
});

// ============================================================
// AUTHENTICATION
// ============================================================

apiRouter.post('/auth/login', (req: Request, res: Response) => {
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!email) {
    res.status(400).json({ error: 'Please enter your email address.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (!password) {
    res.status(400).json({ error: 'Please enter your password.' });
    return;
  }

  const db = getDb();
  const userRow = db
    .prepare('SELECT id, email, password_hash, role, full_name, mobile FROM users WHERE email = ? COLLATE NOCASE')
    .get(email) as
    | { id: number; email: string; password_hash: string; role: string; full_name: string; mobile: string }
    | undefined;

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Wrong email or password.' });
    return;
  }

  const { token } = createSession(Number(userRow.id));
  setSessionCookie(req, res, token);
  const fullUser = loadUserByToken(token);
  res.json({ token, user: fullUser });
});

// Patient-ONLY self-signup — strictly hardcodes role = 'patient'
apiRouter.post('/auth/signup', (req: Request, res: Response) => {
  const fullName = safeStr(req.body?.full_name || req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const mobile = cleanDigits(req.body?.mobile);
  const password = String(req.body?.password ?? '');

  if (!fullName) {
    res.status(400).json({ error: 'Full name is required.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: 'Mobile number must be at least 10 digits.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const db = getDb();
  const exists = db
    .prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE')
    .get(email);
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  let newUserId = 0;
  try {
    // SECURITY: Always enforce 'patient' role regardless of client payload
    const uRes = db
      .prepare(
        'INSERT INTO users (email, password_hash, role, full_name, mobile, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(email, hashPassword(password), 'patient', fullName, mobile, now);
    newUserId = Number(uRes.lastInsertRowid);

    const patientCode = generatePatientCode(db);
    db.prepare(
      `INSERT INTO patients (patient_code, user_id, name, email, age, gender, mobile, address, blood_group, problem, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(patientCode, newUserId, fullName, email, 0, 'Other', mobile, '', 'Unknown', '', now);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Signup failed:', err);
    res.status(500).json({ error: 'Unable to create account. Please try again.' });
    return;
  }

  const { token } = createSession(newUserId);
  setSessionCookie(req, res, token);
  const fullUser = loadUserByToken(token);
  res.status(201).json({
    token,
    user: fullUser,
    message: 'Patient account created successfully.',
  });
});

apiRouter.post('/auth/logout', (req: Request, res: Response) => {
  const token = extractToken(req);
  if (token) deleteSession(token);
  clearSessionCookie(req, res);
  res.json({ message: 'Logged out successfully.' });
});

apiRouter.get('/auth/me', (req: Request, res: Response) => {
  const token = extractToken(req);
  if (!token) {
    res.json({ user: null });
    return;
  }
  const user = loadUserByToken(token);
  res.json({ user });
});

// ============================================================
// SHARED AUTHENTICATED READ-ONLY CATALOGS
// ============================================================

apiRouter.get('/hospital/settings', requireAuth, requireRole('admin'), (_req: Request, res: Response) => {
  res.json({ settings: getHospitalSettingsRow() });
});

apiRouter.put('/hospital/settings', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const hospitalName = safeStr(req.body?.hospital_name, 140);
  const emergencyNumber = safeStr(req.body?.emergency_number, 60);
  const generalPhone = safeStr(req.body?.general_phone, 60);
  const email = safeStr(req.body?.email, 160);
  const address = safeStr(req.body?.address, 260);
  const opdHours = safeStr(req.body?.opd_hours, 160);

  if (!hospitalName) {
    res.status(400).json({ error: 'Hospital name is required.' });
    return;
  }
  if (!emergencyNumber) {
    res.status(400).json({ error: 'Emergency number is required.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid hospital email.' });
    return;
  }

  const db = getDb();
  db.prepare(
    `UPDATE hospital_settings
     SET hospital_name = ?, emergency_number = ?, general_phone = ?, email = ?, address = ?, opd_hours = ?, updated_at = ?
     WHERE id = 1`
  ).run(hospitalName, emergencyNumber, generalPhone, email, address, opdHours, new Date().toISOString());

  res.json({ settings: getHospitalSettingsRow(), message: 'Hospital settings saved successfully.' });
});

// Departments (All authenticated users can read for booking; Admin-only mutations)
apiRouter.get('/departments', requireAuth, (_req: Request, res: Response) => {
  const db = getDb();
  const departments = db
    .prepare(
      `SELECT d.*,
              (SELECT COUNT(*) FROM doctors doc WHERE doc.department_id = d.id) AS doctor_count
       FROM departments d
       ORDER BY d.id ASC`
    )
    .all();
  res.json({ departments });
});

apiRouter.post('/departments', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const name = safeStr(req.body?.name, 80);
  const description = safeStr(req.body?.description, 260);
  const floor = safeStr(req.body?.floor, 60) || 'Ground Floor';
  const defaultFee = Number(req.body?.default_fee ?? 500);

  if (!name) {
    res.status(400).json({ error: 'Department name is required.' });
    return;
  }
  if (!Number.isFinite(defaultFee) || defaultFee < 0) {
    res.status(400).json({ error: 'Default consultation fee must be 0 or higher.' });
    return;
  }

  const db = getDb();
  try {
    const result = db
      .prepare('INSERT INTO departments (name, description, floor, default_fee, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(name, description, floor, defaultFee, new Date().toISOString());
    const dept = db.prepare('SELECT * FROM departments WHERE id = ?').get(Number(result.lastInsertRowid));
    res.status(201).json({ department: dept, message: 'Department added successfully.' });
  } catch {
    res.status(409).json({ error: 'A department with this name already exists.' });
  }
});

apiRouter.put('/departments/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const name = safeStr(req.body?.name, 80);
  const description = safeStr(req.body?.description, 260);
  const floor = safeStr(req.body?.floor, 60) || 'Ground Floor';
  const defaultFee = Number(req.body?.default_fee ?? 0);

  if (!name) {
    res.status(400).json({ error: 'Department name is required.' });
    return;
  }
  if (!Number.isFinite(defaultFee) || defaultFee < 0) {
    res.status(400).json({ error: 'Default fee must be 0 or higher.' });
    return;
  }

  const db = getDb();
  try {
    const resUpdate = db
      .prepare('UPDATE departments SET name = ?, description = ?, floor = ?, default_fee = ? WHERE id = ?')
      .run(name, description, floor, defaultFee, id);
    if (Number(resUpdate.changes) === 0) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }
    const dept = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
    res.json({ department: dept, message: 'Department updated successfully.' });
  } catch {
    res.status(409).json({ error: 'Department name is already taken.' });
  }
});

apiRouter.delete('/departments/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  const docCount = db.prepare('SELECT COUNT(*) AS cnt FROM doctors WHERE department_id = ?').get(id) as { cnt: number };
  if (Number(docCount.cnt) > 0) {
    res.status(409).json({ error: 'Cannot delete a department that still has assigned doctors.' });
    return;
  }
  const apptCount = db.prepare('SELECT COUNT(*) AS cnt FROM appointments WHERE department_id = ?').get(id) as { cnt: number };
  if (Number(apptCount.cnt) > 0) {
    res.status(409).json({ error: 'Cannot delete a department with existing appointment records.' });
    return;
  }
  db.prepare('DELETE FROM departments WHERE id = ?').run(id);
  res.json({ message: 'Department deleted successfully.' });
});

// Doctors catalog (read: all authenticated, private fields omitted for patients/doctors)
apiRouter.get('/doctors', requireAuth, (req: Request, res: Response) => {
  const db = getDb();
  const role = req.authUser!.role;
  const deptId = req.query.department_id ? Number(req.query.department_id) : null;
  const onlyAvailable = req.query.available === 'true';

  const conditions: string[] = [];
  const params: unknown[] = [];
  if (deptId && Number.isFinite(deptId)) {
    conditions.push('d.department_id = ?');
    params.push(deptId);
  }
  if (onlyAvailable) {
    conditions.push("d.status = 'Available'");
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const fields =
    role === 'admin' || role === 'receptionist'
      ? `d.id, d.user_id, d.name, d.email, d.mobile, d.department_id, dept.name AS department_name,
         d.qualification, d.experience_years, d.room_number, d.fees, d.timing, d.status, d.avatar_key, d.created_at`
      : `d.id, d.name, d.department_id, dept.name AS department_name,
         d.qualification, d.experience_years, d.room_number, d.fees, d.timing, d.status, d.avatar_key`;

  const doctors = db
    .prepare(
      `SELECT ${fields}
       FROM doctors d
       JOIN departments dept ON dept.id = d.department_id
       ${where}
       ORDER BY d.id ASC`
    )
    .all(...params);

  res.json({ doctors });
});

// Admin ONLY: Create Doctor (+ linked User account)
apiRouter.post('/doctors', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? '');
  const departmentId = Number(req.body?.department_id);
  const qualification = safeStr(req.body?.qualification, 120) || 'MBBS, MD';
  const experienceYears = Number(req.body?.experience_years ?? 5);
  const roomNumber = safeStr(req.body?.room_number, 30);
  const fees = Number(req.body?.fees);
  const timing = safeStr(req.body?.timing, 80);
  const status = req.body?.status === 'On Leave' ? 'On Leave' : 'Available';
  const mobile = cleanDigits(req.body?.mobile);

  if (!name) {
    res.status(400).json({ error: 'Doctor name is required.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }
  if (!Number.isFinite(departmentId) || departmentId <= 0) {
    res.status(400).json({ error: 'Please select a department.' });
    return;
  }
  if (!roomNumber) {
    res.status(400).json({ error: 'Room number is required.' });
    return;
  }
  if (!Number.isFinite(fees) || fees < 0) {
    res.status(400).json({ error: 'Consultation fee must be a valid non-negative number.' });
    return;
  }
  if (!timing) {
    res.status(400).json({ error: 'Timing is required.' });
    return;
  }

  const db = getDb();
  const dept = db.prepare('SELECT id FROM departments WHERE id = ?').get(departmentId);
  if (!dept) {
    res.status(400).json({ error: 'Selected department does not exist.' });
    return;
  }
  const existingUser = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').get(email);
  if (existingUser) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const uRes = db
      .prepare('INSERT INTO users (email, password_hash, role, full_name, mobile, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(email, hashPassword(password), 'doctor', name, mobile, now);
    const dRes = db
      .prepare(
        `INSERT INTO doctors
         (user_id, name, email, department_id, qualification, experience_years, room_number, fees, timing, status, avatar_key, mobile, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(Number(uRes.lastInsertRowid), name, email, departmentId, qualification, Math.max(0, experienceYears), roomNumber, fees, timing, status, '', mobile, now);
    db.exec('COMMIT');

    const doctor = db
      .prepare(
        `SELECT d.*, dept.name AS department_name
         FROM doctors d JOIN departments dept ON dept.id = d.department_id
         WHERE d.id = ?`
      )
      .get(Number(dRes.lastInsertRowid));
    res.status(201).json({ doctor, message: 'Doctor account added successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Add doctor error:', err);
    res.status(500).json({ error: 'Failed to create doctor account.' });
  }
});

// Admin ONLY: Edit Doctor
apiRouter.put('/doctors/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM doctors WHERE id = ?').get(id) as
    | { id: number; user_id: number; email: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Doctor not found.' });
    return;
  }

  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? '');
  const departmentId = Number(req.body?.department_id);
  const qualification = safeStr(req.body?.qualification, 120) || 'MBBS, MD';
  const experienceYears = Number(req.body?.experience_years ?? 5);
  const roomNumber = safeStr(req.body?.room_number, 30);
  const fees = Number(req.body?.fees);
  const timing = safeStr(req.body?.timing, 80);
  const status = req.body?.status === 'On Leave' ? 'On Leave' : 'Available';
  const mobile = cleanDigits(req.body?.mobile);

  if (!name) {
    res.status(400).json({ error: 'Doctor name is required.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password && password.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }
  if (!roomNumber) {
    res.status(400).json({ error: 'Room number is required.' });
    return;
  }
  if (!Number.isFinite(fees) || fees < 0) {
    res.status(400).json({ error: 'Consultation fee must be a valid non-negative number.' });
    return;
  }

  const emailConflict = db
    .prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id != ?')
    .get(email, existing.user_id);
  if (emailConflict) {
    res.status(409).json({ error: 'Another account already uses this email.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE doctors
       SET name = ?, email = ?, department_id = ?, qualification = ?, experience_years = ?,
           room_number = ?, fees = ?, timing = ?, status = ?, mobile = ?
       WHERE id = ?`
    ).run(name, email, departmentId, qualification, Math.max(0, experienceYears), roomNumber, fees, timing, status, mobile, id);

    if (password) {
      db.prepare('UPDATE users SET email = ?, full_name = ?, mobile = ?, password_hash = ? WHERE id = ?').run(
        email,
        name,
        mobile,
        hashPassword(password),
        existing.user_id
      );
    } else {
      db.prepare('UPDATE users SET email = ?, full_name = ?, mobile = ? WHERE id = ?').run(
        email,
        name,
        mobile,
        existing.user_id
      );
    }
    db.exec('COMMIT');
    const doctor = db
      .prepare(
        `SELECT d.*, dept.name AS department_name
         FROM doctors d JOIN departments dept ON dept.id = d.department_id
         WHERE d.id = ?`
      )
      .get(id);
    res.json({ doctor, message: 'Doctor updated successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Update doctor error:', err);
    res.status(500).json({ error: 'Failed to update doctor.' });
  }
});

// Admin ONLY: Delete Doctor (+ cascading user login)
apiRouter.delete('/doctors/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  const doc = db.prepare('SELECT user_id FROM doctors WHERE id = ?').get(id) as { user_id: number } | undefined;
  if (!doc) {
    res.status(404).json({ error: 'Doctor not found.' });
    return;
  }
  const billCount = db.prepare('SELECT COUNT(*) AS cnt FROM bills WHERE doctor_id = ?').get(id) as { cnt: number };
  if (Number(billCount.cnt) > 0) {
    res.status(409).json({
      error: 'Cannot delete this doctor because billing records exist. Mark the doctor as On Leave instead.',
    });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(doc.user_id);
  res.json({ message: 'Doctor deleted successfully.' });
});

// ============================================================
// RECEPTIONIST MANAGEMENT (Admin ONLY)
// ============================================================

apiRouter.get('/receptionists', requireAuth, requireRole('admin'), (_req: Request, res: Response) => {
  const db = getDb();
  const receptionists = db.prepare('SELECT * FROM receptionists ORDER BY id ASC').all();
  res.json({ receptionists });
});

apiRouter.post('/receptionists', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? '');
  const mobile = cleanDigits(req.body?.mobile);
  const shift = safeStr(req.body?.shift, 80) || 'Morning (8 AM - 4 PM)';
  const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';

  if (!name) {
    res.status(400).json({ error: 'Receptionist name is required.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: 'Mobile number must be at least 10 digits.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const db = getDb();
  if (db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').get(email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const uRes = db
      .prepare('INSERT INTO users (email, password_hash, role, full_name, mobile, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(email, hashPassword(password), 'receptionist', name, mobile, now);
    const rRes = db
      .prepare('INSERT INTO receptionists (user_id, name, email, mobile, shift, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(Number(uRes.lastInsertRowid), name, email, mobile, shift, status, now);
    db.exec('COMMIT');
    const receptionist = db.prepare('SELECT * FROM receptionists WHERE id = ?').get(Number(rRes.lastInsertRowid));
    res.status(201).json({ receptionist, message: 'Receptionist account created successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Add receptionist error:', err);
    res.status(500).json({ error: 'Failed to create receptionist account.' });
  }
});

apiRouter.put('/receptionists/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM receptionists WHERE id = ?').get(id) as
    | { id: number; user_id: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Receptionist not found.' });
    return;
  }

  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? '');
  const mobile = cleanDigits(req.body?.mobile);
  const shift = safeStr(req.body?.shift, 80) || 'Morning (8 AM - 4 PM)';
  const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';

  if (!name) {
    res.status(400).json({ error: 'Receptionist name is required.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: 'Mobile number must be at least 10 digits.' });
    return;
  }
  if (password && password.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }

  const conflict = db
    .prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id != ?')
    .get(email, existing.user_id);
  if (conflict) {
    res.status(409).json({ error: 'Another account already uses this email.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE receptionists SET name = ?, email = ?, mobile = ?, shift = ?, status = ? WHERE id = ?').run(
      name,
      email,
      mobile,
      shift,
      status,
      id
    );
    if (password) {
      db.prepare('UPDATE users SET email = ?, full_name = ?, mobile = ?, password_hash = ? WHERE id = ?').run(
        email,
        name,
        mobile,
        hashPassword(password),
        existing.user_id
      );
    } else {
      db.prepare('UPDATE users SET email = ?, full_name = ?, mobile = ? WHERE id = ?').run(
        email,
        name,
        mobile,
        existing.user_id
      );
    }
    db.exec('COMMIT');
    const receptionist = db.prepare('SELECT * FROM receptionists WHERE id = ?').get(id);
    res.json({ receptionist, message: 'Receptionist updated successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Update receptionist error:', err);
    res.status(500).json({ error: 'Failed to update receptionist.' });
  }
});

apiRouter.delete('/receptionists/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  const row = db.prepare('SELECT user_id FROM receptionists WHERE id = ?').get(id) as { user_id: number } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Receptionist not found.' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(row.user_id);
  res.json({ message: 'Receptionist deleted successfully.' });
});

// ============================================================
// ADMIN DASHBOARD KPIs
// ============================================================

apiRouter.get('/admin/dashboard', requireAuth, requireRole('admin'), (_req: Request, res: Response) => {
  const db = getDb();
  const today = getTodayISO();

  const stats = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM patients) AS total_patients,
        (SELECT COUNT(*) FROM doctors) AS total_doctors,
        (SELECT COUNT(*) FROM doctors WHERE status = 'Available') AS available_doctors,
        (SELECT COUNT(*) FROM appointments WHERE appointment_date = ? AND status != 'Cancelled') AS today_appointments,
        (SELECT COUNT(*) FROM tokens WHERE token_date = ? AND status = 'Waiting') AS waiting_tokens,
        (SELECT COUNT(*) FROM tokens WHERE token_date = ? AND status = 'Serving') AS serving_tokens,
        (SELECT COALESCE(SUM(total_amount), 0) FROM bills WHERE bill_date = ? AND payment_status = 'Paid') AS today_income,
        (SELECT COALESCE(SUM(total_amount), 0) FROM bills WHERE payment_status = 'Unpaid') AS pending_bills_total,
        (SELECT COUNT(*) FROM medicines WHERE stock <= low_stock_threshold) AS low_stock_medicines,
        (SELECT COUNT(*) FROM receptionists) AS total_receptionists,
        (SELECT COUNT(*) FROM departments) AS total_departments`
    )
    .get(today, today, today, today);

  const recentTokens = db
    .prepare(
      `SELECT t.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM tokens t
       JOIN patients p ON p.id = t.patient_id
       JOIN doctors d ON d.id = t.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE t.token_date = ?
       ORDER BY t.token_seq ASC
       LIMIT 10`
    )
    .all(today);

  const recentAppointments = db
    .prepare(
      `SELECT a.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, dept.name AS department_name
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       ORDER BY a.appointment_date DESC, a.time_slot ASC
       LIMIT 8`
    )
    .all();

  res.json({ stats, recentTokens, recentAppointments, today });
});

// ============================================================
// PATIENTS (Row-level security strictly enforced)
// ============================================================

// Patient-only: view/edit ONLY own profile
apiRouter.get('/patients/me', requireAuth, requireRole('patient'), (req: Request, res: Response) => {
  const db = getDb();
  const patient = db.prepare('SELECT * FROM patients WHERE user_id = ?').get(req.authUser!.id);
  if (!patient) {
    res.status(404).json({ error: 'Patient profile not found.' });
    return;
  }
  res.json({ patient });
});

apiRouter.put('/patients/me', requireAuth, requireRole('patient'), (req: Request, res: Response) => {
  const name = safeStr(req.body?.name, 120);
  const age = Number(req.body?.age ?? 0);
  const gender = ['Male', 'Female', 'Other'].includes(req.body?.gender) ? req.body.gender : 'Other';
  const mobile = cleanDigits(req.body?.mobile);
  const address = safeStr(req.body?.address, 260);
  const bloodGroup = safeStr(req.body?.blood_group, 15) || 'Unknown';
  const problem = safeStr(req.body?.problem, 300);

  if (!name) {
    res.status(400).json({ error: 'Full name is required.' });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: 'Mobile number must be at least 10 digits.' });
    return;
  }
  if (!Number.isFinite(age) || age < 0 || age > 130) {
    res.status(400).json({ error: 'Please enter a valid age.' });
    return;
  }

  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE patients
       SET name = ?, age = ?, gender = ?, mobile = ?, address = ?, blood_group = ?, problem = ?
       WHERE user_id = ?`
    ).run(name, Math.round(age), gender, mobile, address, bloodGroup, problem, req.authUser!.id);
    db.prepare('UPDATE users SET full_name = ?, mobile = ? WHERE id = ?').run(name, mobile, req.authUser!.id);
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Unable to update profile.' });
    return;
  }

  const patient = db.prepare('SELECT * FROM patients WHERE user_id = ?').get(req.authUser!.id);
  res.json({ patient, message: 'Profile updated successfully.' });
});

// Patient-only complete self-overview (appointments, tokens, prescriptions, bills)
apiRouter.get('/patient/overview', requireAuth, requireRole('patient'), (req: Request, res: Response) => {
  const db = getDb();
  const patient = db.prepare('SELECT * FROM patients WHERE user_id = ?').get(req.authUser!.id) as
    | { id: number }
    | undefined;
  if (!patient) {
    res.status(404).json({ error: 'Patient profile not found.' });
    return;
  }
  const pid = Number(patient.id);

  const appointments = db
    .prepare(
      `SELECT a.*, d.name AS doctor_name, d.room_number, d.fees, dept.name AS department_name
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN departments dept ON dept.id = a.department_id
       WHERE a.patient_id = ?
       ORDER BY a.appointment_date DESC, a.time_slot ASC`
    )
    .all(pid);

  const tokens = db
    .prepare(
      `SELECT t.*, d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM tokens t
       JOIN doctors d ON d.id = t.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE t.patient_id = ?
       ORDER BY t.token_date DESC, t.token_seq DESC`
    )
    .all(pid);

  const prescriptions = db
    .prepare(
      `SELECT rx.*, d.name AS doctor_name, dept.name AS department_name
       FROM prescriptions rx
       JOIN doctors d ON d.id = rx.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE rx.patient_id = ?
       ORDER BY rx.created_at DESC`
    )
    .all(pid)
    .map(formatPrescription);

  const bills = db
    .prepare(
      `SELECT b.*, d.name AS doctor_name, dept.name AS department_name
       FROM bills b
       JOIN doctors d ON d.id = b.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE b.patient_id = ?
       ORDER BY b.created_at DESC`
    )
    .all(pid);

  res.json({ patient, appointments, tokens, prescriptions, bills });
});

// Admin & Receptionist: List/Search ALL patients
apiRouter.get('/patients', requireAuth, requireRole('admin', 'receptionist'), (req: Request, res: Response) => {
  const db = getDb();
  const q = safeStr(req.query.q, 100);
  if (q) {
    const like = `%${q}%`;
    const patients = db
      .prepare(
        `SELECT * FROM patients
         WHERE name LIKE ? OR mobile LIKE ? OR patient_code LIKE ? OR problem LIKE ?
         ORDER BY id DESC`
      )
      .all(like, like, like, like);
    res.json({ patients });
    return;
  }
  const patients = db.prepare('SELECT * FROM patients ORDER BY id DESC').all();
  res.json({ patients });
});

// Admin & Receptionist: Register new patient
apiRouter.post('/patients', requireAuth, requireRole('admin', 'receptionist'), (req: Request, res: Response) => {
  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const age = Number(req.body?.age ?? 0);
  const gender = ['Male', 'Female', 'Other'].includes(req.body?.gender) ? req.body.gender : 'Other';
  const mobile = cleanDigits(req.body?.mobile);
  const address = safeStr(req.body?.address, 260);
  const bloodGroup = safeStr(req.body?.blood_group, 15) || 'Unknown';
  const problem = safeStr(req.body?.problem, 300);

  if (!name) {
    res.status(400).json({ error: 'Patient name is required.' });
    return;
  }
  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: 'Mobile number must be at least 10 digits.' });
    return;
  }
  if (!Number.isFinite(age) || age < 0 || age > 130) {
    res.status(400).json({ error: 'Please enter a valid age.' });
    return;
  }

  const db = getDb();
  const patientCode = generatePatientCode(db);
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO patients (patient_code, user_id, name, email, age, gender, mobile, address, blood_group, problem, created_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(patientCode, name, email, Math.round(age), gender, mobile, address, bloodGroup, problem, now);

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ patient, message: `Patient registered with ID ${patientCode}.` });
});

// Admin & Receptionist: Edit patient
apiRouter.put('/patients/:id', requireAuth, requireRole('admin', 'receptionist'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const age = Number(req.body?.age ?? 0);
  const gender = ['Male', 'Female', 'Other'].includes(req.body?.gender) ? req.body.gender : 'Other';
  const mobile = cleanDigits(req.body?.mobile);
  const address = safeStr(req.body?.address, 260);
  const bloodGroup = safeStr(req.body?.blood_group, 15) || 'Unknown';
  const problem = safeStr(req.body?.problem, 300);

  if (!name) {
    res.status(400).json({ error: 'Patient name is required.' });
    return;
  }
  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: 'Mobile number must be at least 10 digits.' });
    return;
  }

  const db = getDb();
  const updateRes = db
    .prepare(
      `UPDATE patients
       SET name = ?, email = ?, age = ?, gender = ?, mobile = ?, address = ?, blood_group = ?, problem = ?
       WHERE id = ?`
    )
    .run(name, email, Math.round(age), gender, mobile, address, bloodGroup, problem, id);
  if (Number(updateRes.changes) === 0) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
  res.json({ patient, message: 'Patient record updated successfully.' });
});

// Admin ONLY: Delete patient
apiRouter.delete('/patients/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  const pat = db.prepare('SELECT user_id FROM patients WHERE id = ?').get(id) as { user_id: number | null } | undefined;
  if (!pat) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }
  db.prepare('DELETE FROM patients WHERE id = ?').run(id);
  res.json({ message: 'Patient record deleted successfully.' });
});

// Full Patient History (Row-level security: patient=own, doctor=assigned only, admin/receptionist=any)
apiRouter.get('/patients/:id/history', requireAuth, (req: Request, res: Response) => {
  const pid = Number(req.params.id);
  const user = req.authUser!;
  const db = getDb();

  if (user.role === 'patient' && user.patient_id !== pid) {
    res.status(403).json({ error: 'Access Denied: You can only view your own medical history.' });
    return;
  }
  if (user.role === 'doctor') {
    if (!user.doctor_id || !getDoctorAssignedPatientCheck(user.doctor_id, pid)) {
      res.status(403).json({ error: 'Access Denied: This patient is not assigned to you.' });
      return;
    }
  }

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(pid);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }

  const appointments = db
    .prepare(
      `SELECT a.*, d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN departments dept ON dept.id = a.department_id
       WHERE a.patient_id = ?
       ORDER BY a.appointment_date DESC, a.time_slot ASC`
    )
    .all(pid);

  const tokens = db
    .prepare(
      `SELECT t.*, d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM tokens t
       JOIN doctors d ON d.id = t.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE t.patient_id = ?
       ORDER BY t.token_date DESC, t.token_seq DESC`
    )
    .all(pid);

  const prescriptions = db
    .prepare(
      `SELECT rx.*, d.name AS doctor_name, dept.name AS department_name
       FROM prescriptions rx
       JOIN doctors d ON d.id = rx.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE rx.patient_id = ?
       ORDER BY rx.created_at DESC`
    )
    .all(pid)
    .map(formatPrescription);

  const bills =
    user.role === 'doctor'
      ? []
      : db
          .prepare(
            `SELECT b.*, d.name AS doctor_name, dept.name AS department_name
             FROM bills b
             JOIN doctors d ON d.id = b.doctor_id
             JOIN departments dept ON dept.id = d.department_id
             WHERE b.patient_id = ?
             ORDER BY b.created_at DESC`
          )
          .all(pid);

  res.json({ patient, appointments, tokens, prescriptions, bills });
});

// ============================================================
// DOCTOR PANEL (Strictly scoped to logged-in doctor's own records)
// ============================================================

apiRouter.get('/doctor/queue', requireAuth, requireRole('doctor'), (req: Request, res: Response) => {
  const doctorId = req.authUser!.doctor_id;
  if (!doctorId) {
    res.status(404).json({ error: 'Doctor profile not linked.' });
    return;
  }
  const db = getDb();
  const today = getTodayISO();

  const doctor = db
    .prepare(
      `SELECT d.*, dept.name AS department_name
       FROM doctors d JOIN departments dept ON dept.id = d.department_id
       WHERE d.id = ?`
    )
    .get(doctorId);

  const tokens = db
    .prepare(
      `SELECT t.*, p.name AS patient_name, p.patient_code, p.age, p.gender, p.mobile, p.blood_group, p.problem,
              a.reason, a.time_slot
       FROM tokens t
       JOIN patients p ON p.id = t.patient_id
       LEFT JOIN appointments a ON a.id = t.appointment_id
       WHERE t.doctor_id = ? AND t.token_date = ?
       ORDER BY t.token_seq ASC`
    )
    .all(doctorId, today);

  const appointments = db
    .prepare(
      `SELECT a.*, p.name AS patient_name, p.patient_code, p.age, p.gender, p.mobile, p.blood_group, p.problem
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       WHERE a.doctor_id = ? AND a.appointment_date = ?
       ORDER BY a.time_slot ASC`
    )
    .all(doctorId, today);

  const allAppointments = db
    .prepare(
      `SELECT a.*, p.name AS patient_name, p.patient_code, p.age, p.gender, p.mobile, p.problem
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       WHERE a.doctor_id = ?
       ORDER BY a.appointment_date DESC, a.time_slot ASC`
    )
    .all(doctorId);

  const prescriptions = db
    .prepare(
      `SELECT rx.*, p.name AS patient_name, p.patient_code
       FROM prescriptions rx
       JOIN patients p ON p.id = rx.patient_id
       WHERE rx.doctor_id = ?
       ORDER BY rx.created_at DESC`
    )
    .all(doctorId)
    .map(formatPrescription);

  res.json({ doctor, tokens, todayAppointments: appointments, allAppointments, prescriptions, today });
});

apiRouter.get('/doctor/patients', requireAuth, requireRole('doctor'), (req: Request, res: Response) => {
  const doctorId = req.authUser!.doctor_id;
  if (!doctorId) {
    res.status(404).json({ error: 'Doctor profile not linked.' });
    return;
  }
  const db = getDb();
  const q = safeStr(req.query.q, 100);
  const baseQuery = `
    SELECT DISTINCT p.*
    FROM patients p
    WHERE
      EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = p.id AND a.doctor_id = ?) OR
      EXISTS (SELECT 1 FROM tokens t WHERE t.patient_id = p.id AND t.doctor_id = ?) OR
      EXISTS (SELECT 1 FROM prescriptions rx WHERE rx.patient_id = p.id AND rx.doctor_id = ?)
  `;
  if (q) {
    const like = `%${q}%`;
    const patients = db
      .prepare(`${baseQuery} AND (p.name LIKE ? OR p.mobile LIKE ? OR p.patient_code LIKE ?) ORDER BY p.id DESC`)
      .all(doctorId, doctorId, doctorId, like, like, like);
    res.json({ patients });
    return;
  }
  const patients = db.prepare(`${baseQuery} ORDER BY p.id DESC`).all(doctorId, doctorId, doctorId);
  res.json({ patients });
});

// ============================================================
// APPOINTMENTS (Atomic Double-Booking Prevention)
// ============================================================

apiRouter.get('/appointments/slots', requireAuth, (req: Request, res: Response) => {
  const doctorId = Number(req.query.doctor_id);
  const date = safeStr(req.query.date, 20);
  if (!doctorId || !date) {
    res.json({ bookedSlots: [] });
    return;
  }
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT time_slot FROM appointments
       WHERE doctor_id = ? AND appointment_date = ? AND status != 'Cancelled'`
    )
    .all(doctorId, date) as Array<{ time_slot: string }>;
  res.json({ bookedSlots: rows.map((r) => r.time_slot) });
});

apiRouter.get('/appointments', requireAuth, (req: Request, res: Response) => {
  const user = req.authUser!;
  const db = getDb();
  const date = safeStr(req.query.date, 20);

  let sql = `
    SELECT a.*, p.name AS patient_name, p.patient_code, p.mobile AS patient_mobile,
           d.name AS doctor_name, d.room_number, d.fees, dept.name AS department_name
    FROM appointments a
    JOIN patients p ON p.id = a.patient_id
    JOIN doctors d ON d.id = a.doctor_id
    JOIN departments dept ON dept.id = a.department_id
  `;
  const conds: string[] = [];
  const params: unknown[] = [];

  if (user.role === 'patient') {
    conds.push('a.patient_id = ?');
    params.push(user.patient_id ?? -1);
  } else if (user.role === 'doctor') {
    conds.push('a.doctor_id = ?');
    params.push(user.doctor_id ?? -1);
  }
  if (date) {
    conds.push('a.appointment_date = ?');
    params.push(date);
  }
  if (conds.length > 0) sql += ` WHERE ${conds.join(' AND ')}`;
  sql += ' ORDER BY a.appointment_date DESC, a.time_slot ASC';

  res.json({ appointments: db.prepare(sql).all(...params) });
});

apiRouter.post('/appointments', requireAuth, requireRole('patient', 'receptionist', 'admin'), (req: Request, res: Response) => {
  const user = req.authUser!;
  const db = getDb();

  // SECURITY: If patient books, FORCE patient_id to their own ID!
  const patientId = user.role === 'patient' ? Number(user.patient_id) : Number(req.body?.patient_id);
  const doctorId = Number(req.body?.doctor_id);
  const appointmentDate = safeStr(req.body?.appointment_date, 20);
  const timeSlot = safeStr(req.body?.time_slot, 30);
  const reason = safeStr(req.body?.reason, 300);

  if (!patientId || !Number.isFinite(patientId)) {
    res.status(400).json({ error: 'Please select a patient.' });
    return;
  }
  if (!doctorId || !Number.isFinite(doctorId)) {
    res.status(400).json({ error: 'Please select a doctor.' });
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate)) {
    res.status(400).json({ error: 'Please select a valid appointment date.' });
    return;
  }
  if (!timeSlot) {
    res.status(400).json({ error: 'Please select a time slot.' });
    return;
  }

  const doctor = db
    .prepare('SELECT id, department_id, status, name FROM doctors WHERE id = ?')
    .get(doctorId) as { id: number; department_id: number; status: string; name: string } | undefined;
  if (!doctor) {
    res.status(404).json({ error: 'Selected doctor was not found.' });
    return;
  }
  if (doctor.status === 'On Leave') {
    res.status(400).json({ error: `${doctor.name} is currently On Leave. Please choose another doctor.` });
    return;
  }

  const patient = db.prepare('SELECT id FROM patients WHERE id = ?').get(patientId);
  if (!patient) {
    res.status(404).json({ error: 'Selected patient was not found.' });
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare(
        `SELECT id FROM appointments
         WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? AND status != 'Cancelled'`
      )
      .get(doctorId, appointmentDate, timeSlot);
    if (existing) {
      db.exec('ROLLBACK');
      res.status(409).json({
        error: `Slot unavailable: ${doctor.name} is already booked on ${appointmentDate} at ${timeSlot}. Please pick another slot.`,
      });
      return;
    }

    const ins = db
      .prepare(
        `INSERT INTO appointments (patient_id, doctor_id, department_id, appointment_date, time_slot, reason, status, created_by_user_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Scheduled', ?, ?)`
      )
      .run(patientId, doctorId, doctor.department_id, appointmentDate, timeSlot, reason, user.id, now);

    if (reason) {
      db.prepare("UPDATE patients SET problem = ? WHERE id = ? AND (problem IS NULL OR problem = '')").run(reason, patientId);
    }

    db.exec('COMMIT');

    const appointment = db
      .prepare(
        `SELECT a.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, d.room_number, d.fees, dept.name AS department_name
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         JOIN departments dept ON dept.id = a.department_id
         WHERE a.id = ?`
      )
      .get(Number(ins.lastInsertRowid));

    res.status(201).json({ appointment, message: 'Appointment booked successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    const msg = String((err as Error)?.message || '');
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'This doctor is already booked for the selected date and time slot.' });
      return;
    }
    console.error('Appointment booking error:', err);
    res.status(500).json({ error: 'Failed to book appointment.' });
  }
});

apiRouter.patch('/appointments/:id/status', requireAuth, requireRole('patient', 'doctor', 'receptionist', 'admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? '');
  const user = req.authUser!;
  if (!['Scheduled', 'Completed', 'Cancelled'].includes(status)) {
    res.status(400).json({ error: 'Invalid appointment status.' });
    return;
  }

  const db = getDb();
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as
    | { id: number; patient_id: number; doctor_id: number }
    | undefined;
  if (!appt) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }

  if (user.role === 'patient') {
    if (appt.patient_id !== user.patient_id || status !== 'Cancelled') {
      res.status(403).json({ error: 'Access Denied: You can only cancel your own appointment.' });
      return;
    }
  } else if (user.role === 'doctor') {
    if (appt.doctor_id !== user.doctor_id) {
      res.status(403).json({ error: 'Access Denied: You can only update your own appointments.' });
      return;
    }
  }

  db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, id);
  const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
  res.json({ appointment: updated, message: `Appointment marked as ${status}.` });
});

// ============================================================
// OPD TOKEN SYSTEM
// ============================================================

apiRouter.get('/tokens', requireAuth, (req: Request, res: Response) => {
  const user = req.authUser!;
  const db = getDb();
  const date = safeStr(req.query.date, 20) || getTodayISO();

  let sql = `
    SELECT t.*, p.name AS patient_name, p.patient_code, p.mobile AS patient_mobile, p.age, p.gender, p.problem,
           d.name AS doctor_name, d.room_number, dept.name AS department_name
    FROM tokens t
    JOIN patients p ON p.id = t.patient_id
    JOIN doctors d ON d.id = t.doctor_id
    JOIN departments dept ON dept.id = d.department_id
    WHERE t.token_date = ?
  `;
  const params: unknown[] = [date];

  if (user.role === 'patient') {
    sql += ' AND t.patient_id = ?';
    params.push(user.patient_id ?? -1);
  } else if (user.role === 'doctor') {
    sql += ' AND t.doctor_id = ?';
    params.push(user.doctor_id ?? -1);
  }

  sql += ' ORDER BY t.token_seq ASC';
  const tokens = db.prepare(sql).all(...params);
  res.json({ tokens, date });
});

apiRouter.post('/tokens', requireAuth, requireRole('receptionist', 'admin'), (req: Request, res: Response) => {
  const patientId = Number(req.body?.patient_id);
  const doctorId = Number(req.body?.doctor_id);
  const appointmentId = req.body?.appointment_id ? Number(req.body.appointment_id) : null;
  const tokenDate = safeStr(req.body?.token_date, 20) || getTodayISO();

  if (!patientId || !doctorId) {
    res.status(400).json({ error: 'Please select both patient and doctor.' });
    return;
  }

  const db = getDb();
  const patient = db.prepare('SELECT id FROM patients WHERE id = ?').get(patientId);
  const doctor = db.prepare('SELECT id FROM doctors WHERE id = ?').get(doctorId);
  if (!patient || !doctor) {
    res.status(404).json({ error: 'Patient or doctor not found.' });
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const seqRow = db
      .prepare('SELECT MAX(token_seq) AS max_seq FROM tokens WHERE token_date = ?')
      .get(tokenDate) as { max_seq: number | null } | undefined;
    const nextSeq = (seqRow?.max_seq ? Number(seqRow.max_seq) : 0) + 1;
    const tokenNumber = `T-${nextSeq}`;

    const ins = db
      .prepare(
        `INSERT INTO tokens (token_number, token_seq, token_date, patient_id, doctor_id, appointment_id, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Waiting', ?)`
      )
      .run(tokenNumber, nextSeq, tokenDate, patientId, doctorId, appointmentId, now);

    db.exec('COMMIT');

    const token = db
      .prepare(
        `SELECT t.*, p.name AS patient_name, p.patient_code, p.mobile AS patient_mobile,
                d.name AS doctor_name, d.room_number, dept.name AS department_name
         FROM tokens t
         JOIN patients p ON p.id = t.patient_id
         JOIN doctors d ON d.id = t.doctor_id
         JOIN departments dept ON dept.id = d.department_id
         WHERE t.id = ?`
      )
      .get(Number(ins.lastInsertRowid));

    res.status(201).json({ token, message: `Token ${tokenNumber} generated successfully.` });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Generate token error:', err);
    res.status(500).json({ error: 'Failed to generate OPD token.' });
  }
});

// Call Next Token atomically (Receptionist & Admin)
apiRouter.post('/tokens/next', requireAuth, requireRole('receptionist', 'admin'), (req: Request, res: Response) => {
  const db = getDb();
  const tokenDate = safeStr(req.body?.token_date, 20) || getTodayISO();
  const doctorId = req.body?.doctor_id ? Number(req.body.doctor_id) : null;
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    if (doctorId) {
      db.prepare(
        `UPDATE tokens SET status = 'Done', completed_at = ?
         WHERE token_date = ? AND doctor_id = ? AND status = 'Serving'`
      ).run(now, tokenDate, doctorId);
    } else {
      db.prepare(
        `UPDATE tokens SET status = 'Done', completed_at = ?
         WHERE token_date = ? AND status = 'Serving'`
      ).run(now, tokenDate);
    }

    const nextRow = doctorId
      ? (db
          .prepare(
            `SELECT id, token_number FROM tokens
             WHERE token_date = ? AND doctor_id = ? AND status = 'Waiting'
             ORDER BY token_seq ASC LIMIT 1`
          )
          .get(tokenDate, doctorId) as { id: number; token_number: string } | undefined)
      : (db
          .prepare(
            `SELECT id, token_number FROM tokens
             WHERE token_date = ? AND status = 'Waiting'
             ORDER BY token_seq ASC LIMIT 1`
          )
          .get(tokenDate) as { id: number; token_number: string } | undefined);

    if (!nextRow) {
      db.exec('COMMIT');
      res.json({ token: null, message: 'No waiting tokens left in the queue.' });
      return;
    }

    db.prepare(`UPDATE tokens SET status = 'Serving', called_at = ? WHERE id = ?`).run(now, nextRow.id);
    db.exec('COMMIT');

    const token = db
      .prepare(
        `SELECT t.*, p.name AS patient_name, p.patient_code, p.mobile AS patient_mobile,
                d.name AS doctor_name, d.room_number, dept.name AS department_name
         FROM tokens t
         JOIN patients p ON p.id = t.patient_id
         JOIN doctors d ON d.id = t.doctor_id
         JOIN departments dept ON dept.id = d.department_id
         WHERE t.id = ?`
      )
      .get(nextRow.id);

    res.json({ token, message: `Now serving ${nextRow.token_number}.` });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Next token error:', err);
    res.status(500).json({ error: 'Failed to advance queue.' });
  }
});

apiRouter.patch('/tokens/:id/status', requireAuth, requireRole('doctor', 'receptionist', 'admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? '');
  const user = req.authUser!;

  if (!['Waiting', 'Serving', 'Done'].includes(status)) {
    res.status(400).json({ error: 'Status must be Waiting, Serving, or Done.' });
    return;
  }

  const db = getDb();
  const tok = db.prepare('SELECT * FROM tokens WHERE id = ?').get(id) as
    | { id: number; doctor_id: number; appointment_id: number | null; token_number: string }
    | undefined;
  if (!tok) {
    res.status(404).json({ error: 'Token not found.' });
    return;
  }

  if (user.role === 'doctor' && tok.doctor_id !== user.doctor_id) {
    res.status(403).json({ error: 'Access Denied: You can only update your own patients’ tokens.' });
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    if (status === 'Serving') {
      db.prepare("UPDATE tokens SET status = 'Serving', called_at = ? WHERE id = ?").run(now, id);
    } else if (status === 'Done') {
      db.prepare("UPDATE tokens SET status = 'Done', completed_at = ? WHERE id = ?").run(now, id);
      if (tok.appointment_id) {
        db.prepare("UPDATE appointments SET status = 'Completed' WHERE id = ?").run(tok.appointment_id);
      }
    } else {
      db.prepare("UPDATE tokens SET status = 'Waiting' WHERE id = ?").run(id);
    }
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to update token status.' });
    return;
  }

  const updated = db
    .prepare(
      `SELECT t.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, d.room_number
       FROM tokens t
       JOIN patients p ON p.id = t.patient_id
       JOIN doctors d ON d.id = t.doctor_id
       WHERE t.id = ?`
    )
    .get(id);
  res.json({ token: updated, message: `Token ${tok.token_number} marked as ${status}.` });
});

// ============================================================
// PRESCRIPTIONS (Doctor & Admin create; strictly scoped)
// ============================================================

apiRouter.post('/prescriptions', requireAuth, requireRole('doctor', 'admin'), (req: Request, res: Response) => {
  const user = req.authUser!;
  const db = getDb();

  const patientId = Number(req.body?.patient_id);
  const doctorId = user.role === 'doctor' ? Number(user.doctor_id) : Number(req.body?.doctor_id);
  const appointmentId = req.body?.appointment_id ? Number(req.body.appointment_id) : null;
  const tokenId = req.body?.token_id ? Number(req.body.token_id) : null;
  const diagnosis = safeStr(req.body?.diagnosis, 500);
  const notes = safeStr(req.body?.notes, 600);
  const nextVisitDate = safeStr(req.body?.next_visit_date, 20) || null;
  const rawMedicines = Array.isArray(req.body?.medicines) ? req.body.medicines : [];

  if (!patientId || !doctorId) {
    res.status(400).json({ error: 'Patient and doctor are required.' });
    return;
  }
  if (!diagnosis) {
    res.status(400).json({ error: 'Diagnosis is required.' });
    return;
  }

  if (user.role === 'doctor' && !getDoctorAssignedPatientCheck(doctorId, patientId)) {
    res.status(403).json({ error: 'Access Denied: You can only write prescriptions for your own patients.' });
    return;
  }

  const medicines = rawMedicines
    .map((m: Record<string, unknown>) => ({
      name: safeStr(m?.name, 120),
      dosage: safeStr(m?.dosage, 120),
      duration: safeStr(m?.duration, 60),
    }))
    .filter((m: { name: string }) => m.name.length > 0);

  if (medicines.length === 0) {
    res.status(400).json({ error: 'Please add at least one medicine to the prescription.' });
    return;
  }

  const now = new Date().toISOString();
  const ins = db
    .prepare(
      `INSERT INTO prescriptions (patient_id, doctor_id, appointment_id, token_id, diagnosis, medicines_json, notes, next_visit_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(patientId, doctorId, appointmentId, tokenId, diagnosis, JSON.stringify(medicines), notes, nextVisitDate, now);

  if (req.body?.mark_done && tokenId) {
    db.prepare("UPDATE tokens SET status = 'Done', completed_at = ? WHERE id = ? AND doctor_id = ?").run(
      now,
      tokenId,
      doctorId
    );
  }
  if (req.body?.mark_done && appointmentId) {
    db.prepare("UPDATE appointments SET status = 'Completed' WHERE id = ? AND doctor_id = ?").run(
      appointmentId,
      doctorId
    );
  }

  const row = db
    .prepare(
      `SELECT rx.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, dept.name AS department_name
       FROM prescriptions rx
       JOIN patients p ON p.id = rx.patient_id
       JOIN doctors d ON d.id = rx.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE rx.id = ?`
    )
    .get(Number(ins.lastInsertRowid)) as Record<string, unknown>;

  res.status(201).json({
    prescription: formatPrescription(row),
    message: 'Prescription saved successfully.',
  });
});

// ============================================================
// BILLING (Receptionist & Admin create/pay; fee auto-fetched from doctor!)
// ============================================================

apiRouter.get('/bills', requireAuth, requireRole('receptionist', 'admin'), (req: Request, res: Response) => {
  const db = getDb();
  const q = safeStr(req.query.q, 100);
  const status = safeStr(req.query.status, 20);
  const conds: string[] = [];
  const params: unknown[] = [];

  if (q) {
    const like = `%${q}%`;
    conds.push('(b.bill_number LIKE ? OR p.name LIKE ? OR p.patient_code LIKE ? OR p.mobile LIKE ?)');
    params.push(like, like, like, like);
  }
  if (status === 'Paid' || status === 'Unpaid') {
    conds.push('b.payment_status = ?');
    params.push(status);
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const bills = db
    .prepare(
      `SELECT b.*, p.name AS patient_name, p.patient_code, p.mobile AS patient_mobile,
              d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM bills b
       JOIN patients p ON p.id = b.patient_id
       JOIN doctors d ON d.id = b.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       ${where}
       ORDER BY b.id DESC`
    )
    .all(...params);

  res.json({ bills });
});

apiRouter.post('/bills', requireAuth, requireRole('receptionist', 'admin'), (req: Request, res: Response) => {
  const patientId = Number(req.body?.patient_id);
  const doctorId = Number(req.body?.doctor_id);
  const appointmentId = req.body?.appointment_id ? Number(req.body.appointment_id) : null;
  const medicineFee = Number(req.body?.medicine_fee ?? 0);
  const testFee = Number(req.body?.test_fee ?? 0);
  const paymentStatus = req.body?.payment_status === 'Paid' ? 'Paid' : 'Unpaid';
  const paymentMethod = safeStr(req.body?.payment_method, 30) || (paymentStatus === 'Paid' ? 'Cash' : 'Pending');
  const notes = safeStr(req.body?.notes, 300);

  if (!patientId || !doctorId) {
    res.status(400).json({ error: 'Please select both patient and doctor.' });
    return;
  }
  if (!Number.isFinite(medicineFee) || medicineFee < 0 || !Number.isFinite(testFee) || testFee < 0) {
    res.status(400).json({ error: 'Fees must be valid non-negative numbers.' });
    return;
  }

  const db = getDb();
  const patient = db.prepare('SELECT id FROM patients WHERE id = ?').get(patientId);
  const doctor = db.prepare('SELECT id, fees FROM doctors WHERE id = ?').get(doctorId) as
    | { id: number; fees: number }
    | undefined;
  if (!patient || !doctor) {
    res.status(404).json({ error: 'Patient or doctor not found.' });
    return;
  }

  // SECURITY: Always compute consultation fee & total server-side from authoritative doctor fees!
  const consultationFee = Number(doctor.fees);
  const totalAmount = Math.round((consultationFee + medicineFee + testFee) * 100) / 100;
  const billNumber = generateBillNumber(db);
  const now = new Date().toISOString();
  const today = getTodayISO();

  const ins = db
    .prepare(
      `INSERT INTO bills (bill_number, patient_id, doctor_id, appointment_id, consultation_fee, medicine_fee, test_fee, total_amount, payment_status, payment_method, notes, bill_date, paid_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      billNumber,
      patientId,
      doctorId,
      appointmentId,
      consultationFee,
      medicineFee,
      testFee,
      totalAmount,
      paymentStatus,
      paymentMethod,
      notes,
      today,
      paymentStatus === 'Paid' ? now : null,
      now
    );

  const bill = db
    .prepare(
      `SELECT b.*, p.name AS patient_name, p.patient_code, p.mobile AS patient_mobile,
              d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM bills b
       JOIN patients p ON p.id = b.patient_id
       JOIN doctors d ON d.id = b.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE b.id = ?`
    )
    .get(Number(ins.lastInsertRowid));

  res.status(201).json({ bill, message: `Bill ${billNumber} created successfully.` });
});

apiRouter.patch('/bills/:id/pay', requireAuth, requireRole('receptionist', 'admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const status = req.body?.payment_status === 'Unpaid' ? 'Unpaid' : 'Paid';
  const method = safeStr(req.body?.payment_method, 30) || (status === 'Paid' ? 'Cash' : 'Pending');

  const db = getDb();
  const upd = db
    .prepare('UPDATE bills SET payment_status = ?, payment_method = ?, paid_at = ? WHERE id = ?')
    .run(status, method, status === 'Paid' ? new Date().toISOString() : null, id);
  if (Number(upd.changes) === 0) {
    res.status(404).json({ error: 'Bill not found.' });
    return;
  }
  const bill = db
    .prepare(
      `SELECT b.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, dept.name AS department_name
       FROM bills b
       JOIN patients p ON p.id = b.patient_id
       JOIN doctors d ON d.id = b.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE b.id = ?`
    )
    .get(id);
  res.json({ bill, message: `Bill marked as ${status}.` });
});

apiRouter.delete('/bills/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('DELETE FROM bills WHERE id = ?').run(id);
  res.json({ message: 'Bill deleted successfully.' });
});

// ============================================================
// PHARMACY / MEDICINES (Admin writes; Doctor/Receptionist read)
// ============================================================

apiRouter.get('/medicines', requireAuth, requireRole('admin', 'doctor', 'receptionist'), (req: Request, res: Response) => {
  const db = getDb();
  const q = safeStr(req.query.q, 100);
  if (q) {
    const like = `%${q}%`;
    const medicines = db
      .prepare('SELECT * FROM medicines WHERE name LIKE ? OR category LIKE ? OR manufacturer LIKE ? ORDER BY name ASC')
      .all(like, like, like);
    res.json({ medicines });
    return;
  }
  const medicines = db.prepare('SELECT * FROM medicines ORDER BY name ASC').all();
  res.json({ medicines });
});

apiRouter.post('/medicines', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const name = safeStr(req.body?.name, 140);
  const category = safeStr(req.body?.category, 60) || 'Tablet';
  const stock = Number(req.body?.stock ?? 0);
  const lowStockThreshold = Number(req.body?.low_stock_threshold ?? 20);
  const unitPrice = Number(req.body?.unit_price ?? 0);
  const manufacturer = safeStr(req.body?.manufacturer, 120);

  if (!name) {
    res.status(400).json({ error: 'Medicine name is required.' });
    return;
  }
  if (!Number.isFinite(stock) || stock < 0) {
    res.status(400).json({ error: 'Stock quantity must be 0 or higher.' });
    return;
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    res.status(400).json({ error: 'Price must be 0 or higher.' });
    return;
  }

  const db = getDb();
  try {
    const ins = db
      .prepare(
        `INSERT INTO medicines (name, category, stock, low_stock_threshold, unit_price, manufacturer, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(name, category, Math.round(stock), Math.max(0, Math.round(lowStockThreshold)), unitPrice, manufacturer, new Date().toISOString());
    const medicine = db.prepare('SELECT * FROM medicines WHERE id = ?').get(Number(ins.lastInsertRowid));
    res.status(201).json({ medicine, message: 'Medicine added successfully.' });
  } catch {
    res.status(409).json({ error: 'A medicine with this name already exists.' });
  }
});

apiRouter.put('/medicines/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const name = safeStr(req.body?.name, 140);
  const category = safeStr(req.body?.category, 60) || 'Tablet';
  const stock = Number(req.body?.stock ?? 0);
  const lowStockThreshold = Number(req.body?.low_stock_threshold ?? 20);
  const unitPrice = Number(req.body?.unit_price ?? 0);
  const manufacturer = safeStr(req.body?.manufacturer, 120);

  if (!name) {
    res.status(400).json({ error: 'Medicine name is required.' });
    return;
  }
  if (!Number.isFinite(stock) || stock < 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
    res.status(400).json({ error: 'Stock and price must be non-negative numbers.' });
    return;
  }

  const db = getDb();
  try {
    const upd = db
      .prepare(
        `UPDATE medicines
         SET name = ?, category = ?, stock = ?, low_stock_threshold = ?, unit_price = ?, manufacturer = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(name, category, Math.round(stock), Math.max(0, Math.round(lowStockThreshold)), unitPrice, manufacturer, new Date().toISOString(), id);
    if (Number(upd.changes) === 0) {
      res.status(404).json({ error: 'Medicine not found.' });
      return;
    }
    const medicine = db.prepare('SELECT * FROM medicines WHERE id = ?').get(id);
    res.json({ medicine, message: 'Medicine updated successfully.' });
  } catch {
    res.status(409).json({ error: 'Medicine name is already used by another item.' });
  }
});

apiRouter.delete('/medicines/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('DELETE FROM medicines WHERE id = ?').run(id);
  res.json({ message: 'Medicine deleted successfully.' });
});

// ============================================================
// REPORTS (Search patient by name, mobile, or Patient ID)
// ============================================================

apiRouter.get('/reports/search', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
  const q = safeStr(req.query.q, 100);
  const db = getDb();
  if (!q) {
    const patients = db.prepare('SELECT * FROM patients ORDER BY id DESC LIMIT 20').all();
    res.json({ patients });
    return;
  }
  const like = `%${q}%`;
  const patients = db
    .prepare(
      `SELECT * FROM patients
       WHERE name LIKE ? OR mobile LIKE ? OR patient_code LIKE ?
       ORDER BY id DESC`
    )
    .all(like, like, like);
  res.json({ patients });
});
