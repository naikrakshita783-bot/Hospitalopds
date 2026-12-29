import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';

let dbInstance: DatabaseSync | null = null;

export function getTodayISO(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function resolveDbPath(): string {
  if (process.env.DATABASE_PATH) {
    return path.resolve(process.env.DATABASE_PATH);
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return '/tmp/citycare.db';
  }
  return path.resolve('./data/citycare.db');
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  let dbPath = resolveDbPath();
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    // Verify directory is writable (catches read-only serverless bundles)
    fs.accessSync(path.dirname(dbPath), fs.constants.W_OK);
  } catch {
    dbPath = '/tmp/citycare.db';
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  dbInstance = db;
  initSchema(db);
  seedDatabaseIfEmpty(db);
  ensureDemoAccounts(db);
  return db;
}

function ensureDemoAccounts(db: DatabaseSync): void {
  const demoUsers: Array<{ email: string; password: string; role: 'admin' | 'doctor' | 'receptionist' | 'patient'; name: string; mobile: string }> = [
    { email: 'admin@citycare.com', password: 'admin123', role: 'admin', name: 'Dr. Vikram Menon', mobile: '9845000001' },
    { email: 'doctor@citycare.com', password: 'doctor123', role: 'doctor', name: 'Dr. Rajesh Sharma', mobile: '9845112201' },
    { email: 'reception@citycare.com', password: 'reception123', role: 'receptionist', name: 'Priya Nair', mobile: '9845220001' },
    { email: 'patient@citycare.com', password: 'patient123', role: 'patient', name: 'Aarav Patel', mobile: '9876543210' },
  ];
  const findStmt = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE');
    const updateStmt = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?');
  const insertStmt = db.prepare(
    'INSERT INTO users (email, password_hash, role, full_name, mobile, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const now = new Date().toISOString();
  for (const d of demoUsers) {
    const existing = findStmt.get(d.email) as { id: number } | undefined;
    if (existing) {
      updateStmt.run(hashPassword(d.password), Number(existing.id));
    } else {
      insertStmt.run(d.email, hashPassword(d.password), d.role, d.name, d.mobile, now);
    }
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS hospital_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      hospital_name TEXT NOT NULL,
      emergency_number TEXT NOT NULL,
      general_phone TEXT NOT NULL,
      email TEXT NOT NULL,
      address TEXT NOT NULL,
      opd_hours TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('patient', 'doctor', 'receptionist', 'admin')),
      full_name TEXT NOT NULL,
      mobile TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TRIGGER IF NOT EXISTS prevent_user_role_change
      BEFORE UPDATE OF role ON users
      WHEN NEW.role != OLD.role
    BEGIN
      SELECT RAISE(ABORT, 'User role is immutable and cannot be changed.');
    END;

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      floor TEXT NOT NULL DEFAULT 'Ground Floor',
      default_fee INTEGER NOT NULL DEFAULT 500,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      department_id INTEGER NOT NULL,
      qualification TEXT NOT NULL DEFAULT 'MBBS, MD',
      experience_years INTEGER NOT NULL DEFAULT 8,
      room_number TEXT NOT NULL,
      fees INTEGER NOT NULL,
      timing TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'On Leave')),
      avatar_key TEXT NOT NULL DEFAULT '',
      mobile TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS receptionists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      mobile TEXT NOT NULL,
      shift TEXT NOT NULL DEFAULT 'Morning (8 AM - 4 PM)',
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_code TEXT NOT NULL UNIQUE,
      user_id INTEGER UNIQUE,
      name TEXT NOT NULL,
      email TEXT DEFAULT '',
      age INTEGER NOT NULL DEFAULT 0,
      gender TEXT NOT NULL DEFAULT 'Other' CHECK (gender IN ('Male', 'Female', 'Other')),
      mobile TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      blood_group TEXT NOT NULL DEFAULT 'Unknown',
      problem TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER NOT NULL,
      department_id INTEGER NOT NULL,
      appointment_date TEXT NOT NULL,
      time_slot TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'Completed', 'Cancelled')),
      created_by_user_id INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_no_double_book
      ON appointments (doctor_id, appointment_date, time_slot)
      WHERE status != 'Cancelled';

    CREATE TABLE IF NOT EXISTS tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_number TEXT NOT NULL,
      token_seq INTEGER NOT NULL,
      token_date TEXT NOT NULL,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER NOT NULL,
      appointment_id INTEGER,
      status TEXT NOT NULL DEFAULT 'Waiting' CHECK (status IN ('Waiting', 'Serving', 'Done')),
      called_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
      FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_tokens_unique_per_day
      ON tokens (token_date, token_seq);

    CREATE TABLE IF NOT EXISTS prescriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER NOT NULL,
      appointment_id INTEGER,
      token_id INTEGER,
      diagnosis TEXT NOT NULL,
      medicines_json TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      next_visit_date TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
      FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL,
      FOREIGN KEY (token_id) REFERENCES tokens(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_number TEXT NOT NULL UNIQUE,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER NOT NULL,
      appointment_id INTEGER,
      consultation_fee REAL NOT NULL DEFAULT 0,
      medicine_fee REAL NOT NULL DEFAULT 0,
      test_fee REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (payment_status IN ('Paid', 'Unpaid')),
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      notes TEXT NOT NULL DEFAULT '',
      bill_date TEXT NOT NULL,
      paid_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE RESTRICT,
      FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS medicines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL DEFAULT 'Tablet',
      stock INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 20,
      unit_price REAL NOT NULL DEFAULT 0,
      manufacturer TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );
  `);
}

function seedDatabaseIfEmpty(db: DatabaseSync): void {
  const existingUsers = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (Number(existingUsers.count) > 0) return;

  const now = new Date().toISOString();
  const today = getTodayISO();

  db.exec('BEGIN IMMEDIATE');
  try {
    // 1. Hospital settings
    db.prepare(
      `INSERT INTO hospital_settings (id, hospital_name, emergency_number, general_phone, email, address, opd_hours, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'City Care Hospital',
      '108 / +91 1800-108-2470',
      '+91 80 4120 8900',
      'care@citycarehospital.org',
      '42 MG Road, Health District, Bengaluru 560001',
      'Mon–Sat: 8:00 AM – 8:00 PM · Emergency 24/7',
      now
    );

    // 2. Departments (exact 7 requested)
    const departmentsData = [
      ['General Medicine', 'Primary care, fever, infections, diabetes, and preventive health checkups.', 'Ground Floor', 500],
      ['Cardiology', 'Comprehensive heart care, ECG, echocardiography, and hypertension clinic.', '2nd Floor', 800],
      ['Ortho', 'Bone fractures, joint replacement, spine care, and sports injury rehab.', '1st Floor', 700],
      ['Skin', 'Dermatology, allergies, acne, hair care, and minor skin procedures.', '1st Floor', 600],
      ['Dental', 'Root canal, scaling, braces, implants, and pediatric dental care.', 'Ground Floor', 550],
      ['Eye', 'Vision screening, cataract surgery, glaucoma, and retinal care.', '3rd Floor', 600],
      ['Child', 'Pediatrics, newborn care, immunizations, and child growth clinics.', '2nd Floor', 650],
    ] as const;

    const deptIds: Record<string, number> = {};
    const insertDept = db.prepare(
      'INSERT INTO departments (name, description, floor, default_fee, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    for (const [name, desc, floor, fee] of departmentsData) {
      const res = insertDept.run(name, desc, floor, fee, now);
      deptIds[name] = Number(res.lastInsertRowid);
    }

    // 3. Admin demo account
    const insertUser = db.prepare(
      'INSERT INTO users (email, password_hash, role, full_name, mobile, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insertUser.run('admin@citycare.com', hashPassword('admin123'), 'admin', 'Dr. Vikram Menon', '9845000001', now);

    // 4. Doctors (first one is the demo Doctor account)
    const doctorsData = [
      {
        name: 'Dr. Rajesh Sharma',
        email: 'doctor@citycare.com',
        password: 'doctor123',
        dept: 'Cardiology',
        qualification: 'MBBS, MD, DM (Cardiology)',
        exp: 16,
        room: '201',
        fees: 800,
        timing: '09:00 AM – 02:00 PM',
        status: 'Available',
        avatar_key: 'cardiology',
        mobile: '9845112201',
      },
      {
        name: 'Dr. Ananya Rao',
        email: 'ananya.rao@citycare.com',
        password: 'Doctor@123',
        dept: 'General Medicine',
        qualification: 'MBBS, MD (Internal Medicine)',
        exp: 11,
        room: '104',
        fees: 500,
        timing: '08:30 AM – 01:30 PM',
        status: 'Available',
        avatar_key: 'general',
        mobile: '9845112202',
      },
      {
        name: 'Dr. Vikram Deshmukh',
        email: 'vikram.ortho@citycare.com',
        password: 'Doctor@123',
        dept: 'Ortho',
        qualification: 'MBBS, MS (Orthopedics)',
        exp: 13,
        room: '112',
        fees: 700,
        timing: '10:00 AM – 04:00 PM',
        status: 'Available',
        avatar_key: 'ortho',
        mobile: '9845112203',
      },
      {
        name: 'Dr. Meera Kulkarni',
        email: 'meera.skin@citycare.com',
        password: 'Doctor@123',
        dept: 'Skin',
        qualification: 'MBBS, MD (Dermatology)',
        exp: 9,
        room: '118',
        fees: 600,
        timing: '11:00 AM – 05:00 PM',
        status: 'Available',
        avatar_key: '',
        mobile: '9845112204',
      },
      {
        name: 'Dr. Siddharth Verma',
        email: 'siddharth.dental@citycare.com',
        password: 'Doctor@123',
        dept: 'Dental',
        qualification: 'BDS, MDS (Prosthodontics)',
        exp: 8,
        room: '106',
        fees: 550,
        timing: '09:30 AM – 04:30 PM',
        status: 'Available',
        avatar_key: '',
        mobile: '9845112205',
      },
      {
        name: 'Dr. Kavita Iyer',
        email: 'kavita.eye@citycare.com',
        password: 'Doctor@123',
        dept: 'Eye',
        qualification: 'MBBS, MS (Ophthalmology)',
        exp: 12,
        room: '305',
        fees: 600,
        timing: '09:00 AM – 03:00 PM',
        status: 'Available',
        avatar_key: '',
        mobile: '9845112206',
      },
      {
        name: 'Dr. Rohan Joshi',
        email: 'rohan.child@citycare.com',
        password: 'Doctor@123',
        dept: 'Child',
        qualification: 'MBBS, MD (Pediatrics)',
        exp: 10,
        room: '208',
        fees: 650,
        timing: '10:00 AM – 06:00 PM',
        status: 'On Leave',
        avatar_key: '',
        mobile: '9845112207',
      },
    ];

    const insertDoctor = db.prepare(
      `INSERT INTO doctors
       (user_id, name, email, department_id, qualification, experience_years, room_number, fees, timing, status, avatar_key, mobile, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const doctorIds: number[] = [];
    for (const d of doctorsData) {
      const uRes = insertUser.run(d.email, hashPassword(d.password), 'doctor', d.name, d.mobile, now);
      const dRes = insertDoctor.run(
        Number(uRes.lastInsertRowid),
        d.name,
        d.email,
        deptIds[d.dept],
        d.qualification,
        d.exp,
        d.room,
        d.fees,
        d.timing,
        d.status,
        d.avatar_key,
        d.mobile,
        now
      );
      doctorIds.push(Number(dRes.lastInsertRowid));
    }

    // 5. Receptionists (first one is the demo Receptionist account)
    const receptionistsData = [
      ['Priya Nair', 'reception@citycare.com', 'reception123', '9845220001', 'Morning (8 AM - 4 PM)', 'Active'],
      ['Karthik Gowda', 'karthik.desk@citycare.com', 'reception123', '9845220002', 'Evening (2 PM - 10 PM)', 'Active'],
    ] as const;

    const insertReceptionist = db.prepare(
      `INSERT INTO receptionists (user_id, name, email, mobile, shift, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const [name, email, pass, mobile, shift, status] of receptionistsData) {
      const uRes = insertUser.run(email, hashPassword(pass), 'receptionist', name, mobile, now);
      insertReceptionist.run(Number(uRes.lastInsertRowid), name, email, mobile, shift, status, now);
    }

    // 6. Patients (first one is the demo Patient account)
    const patientUserRes = insertUser.run(
      'patient@citycare.com',
      hashPassword('patient123'),
      'patient',
      'Aarav Patel',
      '9876543210',
      now
    );
    const demoPatientUserId = Number(patientUserRes.lastInsertRowid);

    const insertPatient = db.prepare(
      `INSERT INTO patients (patient_code, user_id, name, email, age, gender, mobile, address, blood_group, problem, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const patientsData = [
      ['CC-1001', demoPatientUserId, 'Aarav Patel', 'patient@citycare.com', 34, 'Male', '9876543210', '14 Indiranagar 2nd Stage, Bengaluru', 'O+', 'Mild chest discomfort during jogging', now],
      ['CC-1002', null, 'Sunita Reddy', '', 52, 'Female', '9845012345', '88 Koramangala 4th Block, Bengaluru', 'A+', 'Elevated blood pressure follow-up', now],
      ['CC-1003', null, 'Mohammed Imran', '', 29, 'Male', '9900112233', '21 Jayanagar 3rd Block, Bengaluru', 'B+', 'Persistent fever and sore throat for 3 days', now],
      ['CC-1004', null, 'Lakshmi Devi', '', 61, 'Female', '9880223344', '7 Malleswaram 8th Cross, Bengaluru', 'AB+', 'Right knee joint pain while climbing stairs', now],
      ['CC-1005', null, 'Riya Sengupta', '', 24, 'Female', '9740334455', '103 Whitefield Main Road, Bengaluru', 'O-', 'Skin rash on forearms after travel', now],
      ['CC-1006', null, 'Deepak Malhotra', '', 45, 'Male', '9611445566', '55 HSR Layout Sector 2, Bengaluru', 'A-', 'Tooth sensitivity on lower left molar', now],
    ] as const;

    const patientIds: number[] = [];
    for (const p of patientsData) {
      const res = insertPatient.run(...p);
      patientIds.push(Number(res.lastInsertRowid));
    }

    // 7. Appointments for today
    const insertAppt = db.prepare(
      `INSERT INTO appointments (patient_id, doctor_id, department_id, appointment_date, time_slot, reason, status, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const appt1 = Number(insertAppt.run(patientIds[0], doctorIds[0], deptIds['Cardiology'], today, '09:30 AM', 'Mild chest discomfort during jogging', 'Scheduled', demoPatientUserId, now).lastInsertRowid);
    const appt2 = Number(insertAppt.run(patientIds[1], doctorIds[0], deptIds['Cardiology'], today, '10:00 AM', 'Blood pressure check & ECG review', 'Scheduled', 1, now).lastInsertRowid);
    const appt3 = Number(insertAppt.run(patientIds[2], doctorIds[1], deptIds['General Medicine'], today, '09:00 AM', 'Fever and sore throat for 3 days', 'Completed', 1, now).lastInsertRowid);
    const appt4 = Number(insertAppt.run(patientIds[3], doctorIds[2], deptIds['Ortho'], today, '10:30 AM', 'Right knee stiffness and pain', 'Scheduled', 1, now).lastInsertRowid);
    const appt5 = Number(insertAppt.run(patientIds[4], doctorIds[3], deptIds['Skin'], today, '11:30 AM', 'Itchy skin rash on forearms', 'Scheduled', 1, now).lastInsertRowid);
    const appt6 = Number(insertAppt.run(patientIds[5], doctorIds[4], deptIds['Dental'], today, '11:00 AM', 'Lower molar sensitivity', 'Scheduled', 1, now).lastInsertRowid);

    // 8. Live OPD Tokens for today (T-1 Done, T-2 Serving, T-3 Waiting, T-4 Waiting)
    const insertToken = db.prepare(
      `INSERT INTO tokens (token_number, token_seq, token_date, patient_id, doctor_id, appointment_id, status, called_at, completed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const t1 = Number(insertToken.run('T-1', 1, today, patientIds[2], doctorIds[1], appt3, 'Done', now, now, now).lastInsertRowid);
    insertToken.run('T-2', 2, today, patientIds[0], doctorIds[0], appt1, 'Serving', now, null, now);
    insertToken.run('T-3', 3, today, patientIds[1], doctorIds[0], appt2, 'Waiting', null, null, now);
    insertToken.run('T-4', 4, today, patientIds[3], doctorIds[2], appt4, 'Waiting', null, null, now);
    insertToken.run('T-5', 5, today, patientIds[4], doctorIds[3], appt5, 'Waiting', null, null, now);

    // 9. Prescriptions
    const insertRx = db.prepare(
      `INSERT INTO prescriptions (patient_id, doctor_id, appointment_id, token_id, diagnosis, medicines_json, notes, next_visit_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertRx.run(
      patientIds[2],
      doctorIds[1],
      appt3,
      t1,
      'Acute viral pharyngitis',
      JSON.stringify([
        { name: 'Paracetamol 500mg', dosage: '1 tablet twice daily after food', duration: '5 days' },
        { name: 'Cetirizine 10mg', dosage: '1 tablet at bedtime', duration: '5 days' },
      ]),
      'Warm salt water gargles twice daily and plenty of fluids.',
      getOffsetDateISO(5),
      now
    );
    insertRx.run(
      patientIds[0],
      doctorIds[0],
      appt1,
      null,
      'Routine cardiovascular screening — mild exercise-induced tightness',
      JSON.stringify([
        { name: 'Aspirin 75mg', dosage: '1 tablet daily after breakfast', duration: '30 days' },
        { name: 'Atorvastatin 10mg', dosage: '1 tablet at night', duration: '30 days' },
      ]),
      'Advise resting ECG and Lipid Profile test. Avoid heavy cardio until review.',
      getOffsetDateISO(14),
      now
    );

    // 10. Bills (Paid + Unpaid)
    const insertBill = db.prepare(
      `INSERT INTO bills (bill_number, patient_id, doctor_id, appointment_id, consultation_fee, medicine_fee, test_fee, total_amount, payment_status, payment_method, notes, bill_date, paid_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertBill.run('BILL-1001', patientIds[2], doctorIds[1], appt3, 500, 140, 250, 890, 'Paid', 'UPI', 'Fever consultation & throat swab', today, now, now);
    insertBill.run('BILL-1002', patientIds[0], doctorIds[0], appt1, 800, 260, 600, 1660, 'Paid', 'Card', 'Cardiology consult + resting ECG', today, now, now);
    insertBill.run('BILL-1003', patientIds[1], doctorIds[0], appt2, 800, 0, 450, 1250, 'Unpaid', 'Pending', 'BP review & lipid panel', today, null, now);
    insertBill.run('BILL-1004', patientIds[3], doctorIds[2], appt4, 700, 180, 500, 1380, 'Paid', 'Cash', 'Orthopedic consult + knee X-ray', today, now, now);

    // 11. Pharmacy Medicines (3 intentionally low stock for immediate warning!)
    const insertMed = db.prepare(
      `INSERT INTO medicines (name, category, stock, low_stock_threshold, unit_price, manufacturer, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const meds = [
      ['Paracetamol 500mg', 'Tablet', 180, 30, 15, 'Cipla Health'],
      ['Amoxicillin 500mg', 'Capsule', 95, 25, 65, 'Sun Pharma'],
      ['Cetirizine 10mg', 'Tablet', 140, 25, 22, 'Dr. Reddy’s'],
      ['Aspirin 75mg', 'Tablet', 12, 25, 18, 'Bayer Care'],
      ['Atorvastatin 10mg', 'Tablet', 75, 20, 48, 'Lupin Ltd'],
      ['Omeprazole 20mg', 'Capsule', 110, 25, 36, 'Torrent Pharma'],
      ['Metformin 500mg', 'Tablet', 14, 30, 28, 'USV Pvt Ltd'],
      ['Azithromycin 500mg', 'Tablet', 8, 20, 92, 'Alembic'],
      ['Ibuprofen 400mg', 'Tablet', 84, 20, 24, 'Abbott'],
      ['ORS Electrolytes Sachet', 'Powder', 65, 20, 21, 'FDC Ltd'],
      ['Moxifloxacin Eye Drops', 'Drops', 28, 10, 135, 'Alcon'],
      ['Hydrocortisone Cream 1%', 'Ointment', 34, 10, 78, 'GSK'],
    ] as const;

    for (const m of meds) {
      insertMed.run(...m, now);
    }

    // Keep unused appt6 referenced cleanly
    void appt6;

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getOffsetDateISO(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function generatePatientCode(db: DatabaseSync): string {
  const row = db
    .prepare("SELECT MAX(CAST(SUBSTR(patient_code, 4) AS INTEGER)) AS max_num FROM patients WHERE patient_code LIKE 'CC-%'")
    .get() as { max_num: number | null } | undefined;
  const next = (row?.max_num ? Number(row.max_num) : 1000) + 1;
  return `CC-${next}`;
}

export function generateBillNumber(db: DatabaseSync): string {
  const row = db
    .prepare("SELECT MAX(CAST(SUBSTR(bill_number, 6) AS INTEGER)) AS max_num FROM bills WHERE bill_number LIKE 'BILL-%'")
    .get() as { max_num: number | null } | undefined;
  const next = (row?.max_num ? Number(row.max_num) : 1000) + 1;
  return `BILL-${next}`;
}
