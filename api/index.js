// server/app.ts
import express2 from "express";

// server/api.ts
import express from "express";

// server/auth.ts
import crypto from "node:crypto";

// server/db.ts
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
var dbInstance = null;
function getTodayISO() {
  const now = /* @__PURE__ */ new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
function resolveDbPath() {
  if (process.env.DATABASE_PATH) {
    return path.resolve(process.env.DATABASE_PATH);
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return "/tmp/citycare.db";
  }
  return path.resolve("./data/citycare.db");
}
function getDb() {
  if (dbInstance) return dbInstance;
  let dbPath = resolveDbPath();
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.accessSync(path.dirname(dbPath), fs.constants.W_OK);
  } catch {
    dbPath = "/tmp/citycare.db";
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  dbInstance = db;
  initSchema(db);
  seedDatabaseIfEmpty(db);
  ensureDemoAccounts(db);
  return db;
}
function ensureDemoAccounts(db) {
  const demoUsers = [
    { email: "admin@citycare.com", password: "admin123", role: "admin", name: "Dr. Vikram Menon", mobile: "9845000001" },
    { email: "doctor@citycare.com", password: "doctor123", role: "doctor", name: "Dr. Rajesh Sharma", mobile: "9845112201" },
    { email: "reception@citycare.com", password: "reception123", role: "receptionist", name: "Priya Nair", mobile: "9845220001" },
    { email: "patient@citycare.com", password: "patient123", role: "patient", name: "Aarav Patel", mobile: "9876543210" }
  ];
  const findStmt = db.prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE");
  const updateStmt = db.prepare("UPDATE users SET password_hash = ?, role = ? WHERE id = ?");
  const insertStmt = db.prepare(
    "INSERT INTO users (email, password_hash, role, full_name, mobile, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  );
  const now = (/* @__PURE__ */ new Date()).toISOString();
  for (const d of demoUsers) {
    const existing = findStmt.get(d.email);
    if (existing) {
      updateStmt.run(hashPassword(d.password), d.role, Number(existing.id));
    } else {
      insertStmt.run(d.email, hashPassword(d.password), d.role, d.name, d.mobile, now);
    }
  }
}
function initSchema(db) {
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
function seedDatabaseIfEmpty(db) {
  const existingUsers = db.prepare("SELECT COUNT(*) as count FROM users").get();
  if (Number(existingUsers.count) > 0) return;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const today = getTodayISO();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      `INSERT INTO hospital_settings (id, hospital_name, emergency_number, general_phone, email, address, opd_hours, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "City Care Hospital",
      "108 / +91 1800-108-2470",
      "+91 80 4120 8900",
      "care@citycarehospital.org",
      "42 MG Road, Health District, Bengaluru 560001",
      "Mon\u2013Sat: 8:00 AM \u2013 8:00 PM \xB7 Emergency 24/7",
      now
    );
    const departmentsData = [
      ["General Medicine", "Primary care, fever, infections, diabetes, and preventive health checkups.", "Ground Floor", 500],
      ["Cardiology", "Comprehensive heart care, ECG, echocardiography, and hypertension clinic.", "2nd Floor", 800],
      ["Ortho", "Bone fractures, joint replacement, spine care, and sports injury rehab.", "1st Floor", 700],
      ["Skin", "Dermatology, allergies, acne, hair care, and minor skin procedures.", "1st Floor", 600],
      ["Dental", "Root canal, scaling, braces, implants, and pediatric dental care.", "Ground Floor", 550],
      ["Eye", "Vision screening, cataract surgery, glaucoma, and retinal care.", "3rd Floor", 600],
      ["Child", "Pediatrics, newborn care, immunizations, and child growth clinics.", "2nd Floor", 650]
    ];
    const deptIds = {};
    const insertDept = db.prepare(
      "INSERT INTO departments (name, description, floor, default_fee, created_at) VALUES (?, ?, ?, ?, ?)"
    );
    for (const [name, desc, floor, fee] of departmentsData) {
      const res = insertDept.run(name, desc, floor, fee, now);
      deptIds[name] = Number(res.lastInsertRowid);
    }
    const insertUser = db.prepare(
      "INSERT INTO users (email, password_hash, role, full_name, mobile, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    );
    insertUser.run("admin@citycare.com", hashPassword("admin123"), "admin", "Dr. Vikram Menon", "9845000001", now);
    const doctorsData = [
      {
        name: "Dr. Rajesh Sharma",
        email: "doctor@citycare.com",
        password: "doctor123",
        dept: "Cardiology",
        qualification: "MBBS, MD, DM (Cardiology)",
        exp: 16,
        room: "201",
        fees: 800,
        timing: "09:00 AM \u2013 02:00 PM",
        status: "Available",
        avatar_key: "cardiology",
        mobile: "9845112201"
      },
      {
        name: "Dr. Ananya Rao",
        email: "ananya.rao@citycare.com",
        password: "Doctor@123",
        dept: "General Medicine",
        qualification: "MBBS, MD (Internal Medicine)",
        exp: 11,
        room: "104",
        fees: 500,
        timing: "08:30 AM \u2013 01:30 PM",
        status: "Available",
        avatar_key: "general",
        mobile: "9845112202"
      },
      {
        name: "Dr. Vikram Deshmukh",
        email: "vikram.ortho@citycare.com",
        password: "Doctor@123",
        dept: "Ortho",
        qualification: "MBBS, MS (Orthopedics)",
        exp: 13,
        room: "112",
        fees: 700,
        timing: "10:00 AM \u2013 04:00 PM",
        status: "Available",
        avatar_key: "ortho",
        mobile: "9845112203"
      },
      {
        name: "Dr. Meera Kulkarni",
        email: "meera.skin@citycare.com",
        password: "Doctor@123",
        dept: "Skin",
        qualification: "MBBS, MD (Dermatology)",
        exp: 9,
        room: "118",
        fees: 600,
        timing: "11:00 AM \u2013 05:00 PM",
        status: "Available",
        avatar_key: "",
        mobile: "9845112204"
      },
      {
        name: "Dr. Siddharth Verma",
        email: "siddharth.dental@citycare.com",
        password: "Doctor@123",
        dept: "Dental",
        qualification: "BDS, MDS (Prosthodontics)",
        exp: 8,
        room: "106",
        fees: 550,
        timing: "09:30 AM \u2013 04:30 PM",
        status: "Available",
        avatar_key: "",
        mobile: "9845112205"
      },
      {
        name: "Dr. Kavita Iyer",
        email: "kavita.eye@citycare.com",
        password: "Doctor@123",
        dept: "Eye",
        qualification: "MBBS, MS (Ophthalmology)",
        exp: 12,
        room: "305",
        fees: 600,
        timing: "09:00 AM \u2013 03:00 PM",
        status: "Available",
        avatar_key: "",
        mobile: "9845112206"
      },
      {
        name: "Dr. Rohan Joshi",
        email: "rohan.child@citycare.com",
        password: "Doctor@123",
        dept: "Child",
        qualification: "MBBS, MD (Pediatrics)",
        exp: 10,
        room: "208",
        fees: 650,
        timing: "10:00 AM \u2013 06:00 PM",
        status: "On Leave",
        avatar_key: "",
        mobile: "9845112207"
      }
    ];
    const insertDoctor = db.prepare(
      `INSERT INTO doctors
       (user_id, name, email, department_id, qualification, experience_years, room_number, fees, timing, status, avatar_key, mobile, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const doctorIds = [];
    for (const d of doctorsData) {
      const uRes = insertUser.run(d.email, hashPassword(d.password), "doctor", d.name, d.mobile, now);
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
    const receptionistsData = [
      ["Priya Nair", "reception@citycare.com", "reception123", "9845220001", "Morning (8 AM - 4 PM)", "Active"],
      ["Karthik Gowda", "karthik.desk@citycare.com", "reception123", "9845220002", "Evening (2 PM - 10 PM)", "Active"]
    ];
    const insertReceptionist = db.prepare(
      `INSERT INTO receptionists (user_id, name, email, mobile, shift, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const [name, email, pass, mobile, shift, status] of receptionistsData) {
      const uRes = insertUser.run(email, hashPassword(pass), "receptionist", name, mobile, now);
      insertReceptionist.run(Number(uRes.lastInsertRowid), name, email, mobile, shift, status, now);
    }
    const patientUserRes = insertUser.run(
      "patient@citycare.com",
      hashPassword("patient123"),
      "patient",
      "Aarav Patel",
      "9876543210",
      now
    );
    const demoPatientUserId = Number(patientUserRes.lastInsertRowid);
    const insertPatient = db.prepare(
      `INSERT INTO patients (patient_code, user_id, name, email, age, gender, mobile, address, blood_group, problem, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const patientsData = [
      ["CC-1001", demoPatientUserId, "Aarav Patel", "patient@citycare.com", 34, "Male", "9876543210", "14 Indiranagar 2nd Stage, Bengaluru", "O+", "Mild chest discomfort during jogging", now],
      ["CC-1002", null, "Sunita Reddy", "", 52, "Female", "9845012345", "88 Koramangala 4th Block, Bengaluru", "A+", "Elevated blood pressure follow-up", now],
      ["CC-1003", null, "Mohammed Imran", "", 29, "Male", "9900112233", "21 Jayanagar 3rd Block, Bengaluru", "B+", "Persistent fever and sore throat for 3 days", now],
      ["CC-1004", null, "Lakshmi Devi", "", 61, "Female", "9880223344", "7 Malleswaram 8th Cross, Bengaluru", "AB+", "Right knee joint pain while climbing stairs", now],
      ["CC-1005", null, "Riya Sengupta", "", 24, "Female", "9740334455", "103 Whitefield Main Road, Bengaluru", "O-", "Skin rash on forearms after travel", now],
      ["CC-1006", null, "Deepak Malhotra", "", 45, "Male", "9611445566", "55 HSR Layout Sector 2, Bengaluru", "A-", "Tooth sensitivity on lower left molar", now]
    ];
    const patientIds = [];
    for (const p of patientsData) {
      const res = insertPatient.run(...p);
      patientIds.push(Number(res.lastInsertRowid));
    }
    const insertAppt = db.prepare(
      `INSERT INTO appointments (patient_id, doctor_id, department_id, appointment_date, time_slot, reason, status, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const appt1 = Number(insertAppt.run(patientIds[0], doctorIds[0], deptIds["Cardiology"], today, "09:30 AM", "Mild chest discomfort during jogging", "Scheduled", demoPatientUserId, now).lastInsertRowid);
    const appt2 = Number(insertAppt.run(patientIds[1], doctorIds[0], deptIds["Cardiology"], today, "10:00 AM", "Blood pressure check & ECG review", "Scheduled", 1, now).lastInsertRowid);
    const appt3 = Number(insertAppt.run(patientIds[2], doctorIds[1], deptIds["General Medicine"], today, "09:00 AM", "Fever and sore throat for 3 days", "Completed", 1, now).lastInsertRowid);
    const appt4 = Number(insertAppt.run(patientIds[3], doctorIds[2], deptIds["Ortho"], today, "10:30 AM", "Right knee stiffness and pain", "Scheduled", 1, now).lastInsertRowid);
    const appt5 = Number(insertAppt.run(patientIds[4], doctorIds[3], deptIds["Skin"], today, "11:30 AM", "Itchy skin rash on forearms", "Scheduled", 1, now).lastInsertRowid);
    const appt6 = Number(insertAppt.run(patientIds[5], doctorIds[4], deptIds["Dental"], today, "11:00 AM", "Lower molar sensitivity", "Scheduled", 1, now).lastInsertRowid);
    const insertToken = db.prepare(
      `INSERT INTO tokens (token_number, token_seq, token_date, patient_id, doctor_id, appointment_id, status, called_at, completed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const t1 = Number(insertToken.run("T-1", 1, today, patientIds[2], doctorIds[1], appt3, "Done", now, now, now).lastInsertRowid);
    insertToken.run("T-2", 2, today, patientIds[0], doctorIds[0], appt1, "Serving", now, null, now);
    insertToken.run("T-3", 3, today, patientIds[1], doctorIds[0], appt2, "Waiting", null, null, now);
    insertToken.run("T-4", 4, today, patientIds[3], doctorIds[2], appt4, "Waiting", null, null, now);
    insertToken.run("T-5", 5, today, patientIds[4], doctorIds[3], appt5, "Waiting", null, null, now);
    const insertRx = db.prepare(
      `INSERT INTO prescriptions (patient_id, doctor_id, appointment_id, token_id, diagnosis, medicines_json, notes, next_visit_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertRx.run(
      patientIds[2],
      doctorIds[1],
      appt3,
      t1,
      "Acute viral pharyngitis",
      JSON.stringify([
        { name: "Paracetamol 500mg", dosage: "1 tablet twice daily after food", duration: "5 days" },
        { name: "Cetirizine 10mg", dosage: "1 tablet at bedtime", duration: "5 days" }
      ]),
      "Warm salt water gargles twice daily and plenty of fluids.",
      getOffsetDateISO(5),
      now
    );
    insertRx.run(
      patientIds[0],
      doctorIds[0],
      appt1,
      null,
      "Routine cardiovascular screening \u2014 mild exercise-induced tightness",
      JSON.stringify([
        { name: "Aspirin 75mg", dosage: "1 tablet daily after breakfast", duration: "30 days" },
        { name: "Atorvastatin 10mg", dosage: "1 tablet at night", duration: "30 days" }
      ]),
      "Advise resting ECG and Lipid Profile test. Avoid heavy cardio until review.",
      getOffsetDateISO(14),
      now
    );
    const insertBill = db.prepare(
      `INSERT INTO bills (bill_number, patient_id, doctor_id, appointment_id, consultation_fee, medicine_fee, test_fee, total_amount, payment_status, payment_method, notes, bill_date, paid_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertBill.run("BILL-1001", patientIds[2], doctorIds[1], appt3, 500, 140, 250, 890, "Paid", "UPI", "Fever consultation & throat swab", today, now, now);
    insertBill.run("BILL-1002", patientIds[0], doctorIds[0], appt1, 800, 260, 600, 1660, "Paid", "Card", "Cardiology consult + resting ECG", today, now, now);
    insertBill.run("BILL-1003", patientIds[1], doctorIds[0], appt2, 800, 0, 450, 1250, "Unpaid", "Pending", "BP review & lipid panel", today, null, now);
    insertBill.run("BILL-1004", patientIds[3], doctorIds[2], appt4, 700, 180, 500, 1380, "Paid", "Cash", "Orthopedic consult + knee X-ray", today, now, now);
    const insertMed = db.prepare(
      `INSERT INTO medicines (name, category, stock, low_stock_threshold, unit_price, manufacturer, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const meds = [
      ["Paracetamol 500mg", "Tablet", 180, 30, 15, "Cipla Health"],
      ["Amoxicillin 500mg", "Capsule", 95, 25, 65, "Sun Pharma"],
      ["Cetirizine 10mg", "Tablet", 140, 25, 22, "Dr. Reddy\u2019s"],
      ["Aspirin 75mg", "Tablet", 12, 25, 18, "Bayer Care"],
      ["Atorvastatin 10mg", "Tablet", 75, 20, 48, "Lupin Ltd"],
      ["Omeprazole 20mg", "Capsule", 110, 25, 36, "Torrent Pharma"],
      ["Metformin 500mg", "Tablet", 14, 30, 28, "USV Pvt Ltd"],
      ["Azithromycin 500mg", "Tablet", 8, 20, 92, "Alembic"],
      ["Ibuprofen 400mg", "Tablet", 84, 20, 24, "Abbott"],
      ["ORS Electrolytes Sachet", "Powder", 65, 20, 21, "FDC Ltd"],
      ["Moxifloxacin Eye Drops", "Drops", 28, 10, 135, "Alcon"],
      ["Hydrocortisone Cream 1%", "Ointment", 34, 10, 78, "GSK"]
    ];
    for (const m of meds) {
      insertMed.run(...m, now);
    }
    void appt6;
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
function getOffsetDateISO(offsetDays) {
  const d = /* @__PURE__ */ new Date();
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
function generatePatientCode(db) {
  const row = db.prepare("SELECT MAX(CAST(SUBSTR(patient_code, 4) AS INTEGER)) AS max_num FROM patients WHERE patient_code LIKE 'CC-%'").get();
  const next = (row?.max_num ? Number(row.max_num) : 1e3) + 1;
  return `CC-${next}`;
}
function generateBillNumber(db) {
  const row = db.prepare("SELECT MAX(CAST(SUBSTR(bill_number, 6) AS INTEGER)) AS max_num FROM bills WHERE bill_number LIKE 'BILL-%'").get();
  const next = (row?.max_num ? Number(row.max_num) : 1e3) + 1;
  return `BILL-${next}`;
}

// server/auth.ts
var SESSION_COOKIE_NAME = "citycare_session";
var SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS || 168);
var SESSION_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0 ? process.env.SESSION_SECRET.trim() : crypto.randomBytes(32).toString("hex");
function signTokenPayload(payloadB64) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(payloadB64).digest("base64url");
}
function encodeSignedToken(userId, email, expiresAtMs) {
  const payload = JSON.stringify({
    uid: userId,
    email,
    exp: expiresAtMs,
    jti: crypto.randomBytes(12).toString("hex")
  });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = signTokenPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}
function verifySignedToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;
  const expected = signTokenPayload(payloadB64);
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (typeof parsed.uid !== "number" || typeof parsed.email !== "string" || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    return { uid: parsed.uid, email: parsed.email, exp: parsed.exp };
  } catch {
    return null;
  }
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}
function createSession(userId) {
  const db = getDb();
  const userRow = db.prepare("SELECT email FROM users WHERE id = ?").get(userId);
  const expiresAtMs = Date.now() + SESSION_TTL_HOURS * 3600 * 1e3;
  const expiresAt = new Date(expiresAtMs).toISOString();
  const token = encodeSignedToken(userId, String(userRow?.email || ""), expiresAtMs);
  db.prepare(
    "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)"
  ).run(token, userId, (/* @__PURE__ */ new Date()).toISOString(), expiresAt);
  return { token, expiresAt };
}
var revokedTokenHashes = /* @__PURE__ */ new Set();
function hashTokenForRevocation(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
function deleteSession(token) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  revokedTokenHashes.add(hashTokenForRevocation(token));
}
function parseCookieHeader(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}
function setSessionCookie(req, res, token) {
  const maxAge = SESSION_TTL_HOURS * 3600;
  const isHttps = req.secure || String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
  if (isHttps) {
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`
    );
  }
}
function clearSessionCookie(req, res) {
  const isHttps = req.secure || String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
  if (isHttps) {
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`
    );
  }
}
function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  return null;
}
function loadUserByToken(token) {
  const db = getDb();
  const row = db.prepare(
    `SELECT
        u.id, u.email, u.role, u.full_name, u.mobile, s.expires_at,
        d.id AS doctor_id,
        p.id AS patient_id,
        r.id AS receptionist_id
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN doctors d ON d.user_id = u.id
      LEFT JOIN patients p ON p.user_id = u.id
      LEFT JOIN receptionists r ON r.user_id = u.id
      WHERE s.token = ?`
  ).get(token);
  if (row) {
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
      return null;
    }
    return {
      id: Number(row.id),
      email: String(row.email),
      role: row.role,
      full_name: String(row.full_name),
      mobile: String(row.mobile || ""),
      doctor_id: row.doctor_id ? Number(row.doctor_id) : null,
      patient_id: row.patient_id ? Number(row.patient_id) : null,
      receptionist_id: row.receptionist_id ? Number(row.receptionist_id) : null
    };
  }
  if (revokedTokenHashes.has(hashTokenForRevocation(token))) return null;
  const claims = verifySignedToken(token);
  if (!claims || !claims.email) return null;
  const userRow = db.prepare(
    `SELECT
        u.id, u.email, u.role, u.full_name, u.mobile,
        d.id AS doctor_id,
        p.id AS patient_id,
        r.id AS receptionist_id
      FROM users u
      LEFT JOIN doctors d ON d.user_id = u.id
      LEFT JOIN patients p ON p.user_id = u.id
      LEFT JOIN receptionists r ON r.user_id = u.id
      WHERE u.email = ? COLLATE NOCASE`
  ).get(claims.email);
  if (!userRow) return null;
  return {
    id: Number(userRow.id),
    email: String(userRow.email),
    role: userRow.role,
    full_name: String(userRow.full_name),
    mobile: String(userRow.mobile || ""),
    doctor_id: userRow.doctor_id ? Number(userRow.doctor_id) : null,
    patient_id: userRow.patient_id ? Number(userRow.patient_id) : null,
    receptionist_id: userRow.receptionist_id ? Number(userRow.receptionist_id) : null
  };
}
function verifyMutationOrigin(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    next();
    return;
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    next();
    return;
  }
  if (req.headers["x-requested-with"] === "CityCareHMS") {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(String(origin)).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      res.status(403).json({ error: "Invalid request origin." });
      return;
    }
    res.status(403).json({ error: "Cross-origin mutation blocked." });
    return;
  }
  next();
}
function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: "Authentication required. Please log in." });
    return;
  }
  const user = loadUserByToken(token);
  if (!user) {
    res.status(401).json({ error: "Your session has expired. Please log in again." });
    return;
  }
  req.authUser = user;
  req.sessionToken = token;
  next();
}
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.authUser) {
      res.status(401).json({ error: "Authentication required. Please log in." });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Access Denied: ${req.authUser.role} role is not permitted to perform this action.`
      });
      return;
    }
    next();
  };
}

// server/api.ts
var apiRouter = express.Router();
apiRouter.use(verifyMutationOrigin);
var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function cleanDigits(val) {
  return String(val ?? "").replace(/\D/g, "");
}
function safeStr(val, maxLen = 240) {
  return String(val ?? "").trim().slice(0, maxLen);
}
function isValidEmail(email) {
  return EMAIL_REGEX.test(email) && email.length <= 160;
}
function parseMedicinesJson(raw) {
  if (typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((m) => ({
      name: safeStr(m?.name, 120),
      dosage: safeStr(m?.dosage, 120),
      duration: safeStr(m?.duration, 60)
    }));
  } catch {
    return [];
  }
}
function formatPrescription(row) {
  return {
    ...row,
    medicines: parseMedicinesJson(row.medicines_json)
  };
}
function getDoctorAssignedPatientCheck(doctorId, patientId) {
  const db = getDb();
  const hit = db.prepare(
    `SELECT 1 AS ok WHERE
        EXISTS (SELECT 1 FROM appointments WHERE doctor_id = ? AND patient_id = ?) OR
        EXISTS (SELECT 1 FROM tokens WHERE doctor_id = ? AND patient_id = ?) OR
        EXISTS (SELECT 1 FROM prescriptions WHERE doctor_id = ? AND patient_id = ?)`
  ).get(doctorId, patientId, doctorId, patientId, doctorId, patientId);
  return Boolean(hit);
}
function getHospitalSettingsRow() {
  const db = getDb();
  return db.prepare("SELECT * FROM hospital_settings WHERE id = 1").get();
}
apiRouter.get("/public/hospital", (_req, res) => {
  const db = getDb();
  const settings = getHospitalSettingsRow();
  const departments = db.prepare("SELECT id, name, description, floor, default_fee FROM departments ORDER BY id ASC").all();
  const doctors = db.prepare(
    `SELECT d.id, d.name, d.department_id, dept.name AS department_name,
              d.qualification, d.experience_years, d.room_number, d.fees, d.timing,
              d.status, d.avatar_key
       FROM doctors d
       JOIN departments dept ON dept.id = d.department_id
       ORDER BY CASE WHEN d.status = 'Available' THEN 0 ELSE 1 END, d.id ASC`
  ).all();
  const statsRow = db.prepare(
    `SELECT
        (SELECT COUNT(*) FROM doctors WHERE status = 'Available') AS available_doctors,
        (SELECT COUNT(*) FROM departments) AS total_departments`
  ).get();
  res.json({ hospital: settings, departments, doctors, stats: statsRow });
});
apiRouter.post("/auth/login", (req, res) => {
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? "");
  if (!email) {
    res.status(400).json({ error: "Please enter your email address." });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (!password) {
    res.status(400).json({ error: "Please enter your password." });
    return;
  }
  const db = getDb();
  const userRow = db.prepare("SELECT id, email, password_hash, role, full_name, mobile FROM users WHERE email = ? COLLATE NOCASE").get(email);
  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: "Wrong email or password." });
    return;
  }
  const { token } = createSession(Number(userRow.id));
  setSessionCookie(req, res, token);
  const fullUser = loadUserByToken(token);
  res.json({ token, user: fullUser });
});
apiRouter.post("/auth/signup", (req, res) => {
  const fullName = safeStr(req.body?.full_name || req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const mobile = cleanDigits(req.body?.mobile);
  const password = String(req.body?.password ?? "");
  if (!fullName) {
    res.status(400).json({ error: "Full name is required." });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: "Mobile number must be at least 10 digits." });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters." });
    return;
  }
  const db = getDb();
  const exists = db.prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE").get(email);
  if (exists) {
    res.status(409).json({ error: "An account with this email already exists." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.exec("BEGIN IMMEDIATE");
  let newUserId = 0;
  try {
    const uRes = db.prepare(
      "INSERT INTO users (email, password_hash, role, full_name, mobile, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(email, hashPassword(password), "patient", fullName, mobile, now);
    newUserId = Number(uRes.lastInsertRowid);
    const patientCode = generatePatientCode(db);
    db.prepare(
      `INSERT INTO patients (patient_code, user_id, name, email, age, gender, mobile, address, blood_group, problem, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(patientCode, newUserId, fullName, email, 0, "Other", mobile, "", "Unknown", "", now);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    console.error("Signup failed:", err);
    res.status(500).json({ error: "Unable to create account. Please try again." });
    return;
  }
  const { token } = createSession(newUserId);
  setSessionCookie(req, res, token);
  const fullUser = loadUserByToken(token);
  res.status(201).json({
    token,
    user: fullUser,
    message: "Patient account created successfully."
  });
});
apiRouter.post("/auth/logout", (req, res) => {
  const token = extractToken(req);
  if (token) deleteSession(token);
  clearSessionCookie(req, res);
  res.json({ message: "Logged out successfully." });
});
apiRouter.get("/auth/me", (req, res) => {
  const token = extractToken(req);
  if (!token) {
    res.json({ user: null });
    return;
  }
  const user = loadUserByToken(token);
  res.json({ user });
});
apiRouter.get("/hospital/settings", requireAuth, (_req, res) => {
  res.json({ settings: getHospitalSettingsRow() });
});
apiRouter.put("/hospital/settings", requireAuth, requireRole("admin"), (req, res) => {
  const hospitalName = safeStr(req.body?.hospital_name, 140);
  const emergencyNumber = safeStr(req.body?.emergency_number, 60);
  const generalPhone = safeStr(req.body?.general_phone, 60);
  const email = safeStr(req.body?.email, 160);
  const address = safeStr(req.body?.address, 260);
  const opdHours = safeStr(req.body?.opd_hours, 160);
  if (!hospitalName) {
    res.status(400).json({ error: "Hospital name is required." });
    return;
  }
  if (!emergencyNumber) {
    res.status(400).json({ error: "Emergency number is required." });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: "Please enter a valid hospital email." });
    return;
  }
  const db = getDb();
  db.prepare(
    `UPDATE hospital_settings
     SET hospital_name = ?, emergency_number = ?, general_phone = ?, email = ?, address = ?, opd_hours = ?, updated_at = ?
     WHERE id = 1`
  ).run(hospitalName, emergencyNumber, generalPhone, email, address, opdHours, (/* @__PURE__ */ new Date()).toISOString());
  res.json({ settings: getHospitalSettingsRow(), message: "Hospital settings saved successfully." });
});
apiRouter.get("/departments", requireAuth, (_req, res) => {
  const db = getDb();
  const departments = db.prepare(
    `SELECT d.*,
              (SELECT COUNT(*) FROM doctors doc WHERE doc.department_id = d.id) AS doctor_count
       FROM departments d
       ORDER BY d.id ASC`
  ).all();
  res.json({ departments });
});
apiRouter.post("/departments", requireAuth, requireRole("admin"), (req, res) => {
  const name = safeStr(req.body?.name, 80);
  const description = safeStr(req.body?.description, 260);
  const floor = safeStr(req.body?.floor, 60) || "Ground Floor";
  const defaultFee = Number(req.body?.default_fee ?? 500);
  if (!name) {
    res.status(400).json({ error: "Department name is required." });
    return;
  }
  if (!Number.isFinite(defaultFee) || defaultFee < 0) {
    res.status(400).json({ error: "Default consultation fee must be 0 or higher." });
    return;
  }
  const db = getDb();
  try {
    const result = db.prepare("INSERT INTO departments (name, description, floor, default_fee, created_at) VALUES (?, ?, ?, ?, ?)").run(name, description, floor, defaultFee, (/* @__PURE__ */ new Date()).toISOString());
    const dept = db.prepare("SELECT * FROM departments WHERE id = ?").get(Number(result.lastInsertRowid));
    res.status(201).json({ department: dept, message: "Department added successfully." });
  } catch {
    res.status(409).json({ error: "A department with this name already exists." });
  }
});
apiRouter.put("/departments/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const name = safeStr(req.body?.name, 80);
  const description = safeStr(req.body?.description, 260);
  const floor = safeStr(req.body?.floor, 60) || "Ground Floor";
  const defaultFee = Number(req.body?.default_fee ?? 0);
  if (!name) {
    res.status(400).json({ error: "Department name is required." });
    return;
  }
  if (!Number.isFinite(defaultFee) || defaultFee < 0) {
    res.status(400).json({ error: "Default fee must be 0 or higher." });
    return;
  }
  const db = getDb();
  try {
    const resUpdate = db.prepare("UPDATE departments SET name = ?, description = ?, floor = ?, default_fee = ? WHERE id = ?").run(name, description, floor, defaultFee, id);
    if (Number(resUpdate.changes) === 0) {
      res.status(404).json({ error: "Department not found." });
      return;
    }
    const dept = db.prepare("SELECT * FROM departments WHERE id = ?").get(id);
    res.json({ department: dept, message: "Department updated successfully." });
  } catch {
    res.status(409).json({ error: "Department name is already taken." });
  }
});
apiRouter.delete("/departments/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const docCount = db.prepare("SELECT COUNT(*) AS cnt FROM doctors WHERE department_id = ?").get(id);
  if (Number(docCount.cnt) > 0) {
    res.status(409).json({ error: "Cannot delete a department that still has assigned doctors." });
    return;
  }
  const apptCount = db.prepare("SELECT COUNT(*) AS cnt FROM appointments WHERE department_id = ?").get(id);
  if (Number(apptCount.cnt) > 0) {
    res.status(409).json({ error: "Cannot delete a department with existing appointment records." });
    return;
  }
  db.prepare("DELETE FROM departments WHERE id = ?").run(id);
  res.json({ message: "Department deleted successfully." });
});
apiRouter.get("/doctors", requireAuth, (req, res) => {
  const db = getDb();
  const role = req.authUser.role;
  const deptId = req.query.department_id ? Number(req.query.department_id) : null;
  const onlyAvailable = req.query.available === "true";
  const conditions = [];
  const params = [];
  if (deptId && Number.isFinite(deptId)) {
    conditions.push("d.department_id = ?");
    params.push(deptId);
  }
  if (onlyAvailable) {
    conditions.push("d.status = 'Available'");
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const fields = role === "admin" || role === "receptionist" ? `d.id, d.user_id, d.name, d.email, d.mobile, d.department_id, dept.name AS department_name,
         d.qualification, d.experience_years, d.room_number, d.fees, d.timing, d.status, d.avatar_key, d.created_at` : `d.id, d.name, d.department_id, dept.name AS department_name,
         d.qualification, d.experience_years, d.room_number, d.fees, d.timing, d.status, d.avatar_key`;
  const doctors = db.prepare(
    `SELECT ${fields}
       FROM doctors d
       JOIN departments dept ON dept.id = d.department_id
       ${where}
       ORDER BY d.id ASC`
  ).all(...params);
  res.json({ doctors });
});
apiRouter.post("/doctors", requireAuth, requireRole("admin"), (req, res) => {
  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? "");
  const departmentId = Number(req.body?.department_id);
  const qualification = safeStr(req.body?.qualification, 120) || "MBBS, MD";
  const experienceYears = Number(req.body?.experience_years ?? 5);
  const roomNumber = safeStr(req.body?.room_number, 30);
  const fees = Number(req.body?.fees);
  const timing = safeStr(req.body?.timing, 80);
  const status = req.body?.status === "On Leave" ? "On Leave" : "Available";
  const mobile = cleanDigits(req.body?.mobile);
  if (!name) {
    res.status(400).json({ error: "Doctor name is required." });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters." });
    return;
  }
  if (!Number.isFinite(departmentId) || departmentId <= 0) {
    res.status(400).json({ error: "Please select a department." });
    return;
  }
  if (!roomNumber) {
    res.status(400).json({ error: "Room number is required." });
    return;
  }
  if (!Number.isFinite(fees) || fees < 0) {
    res.status(400).json({ error: "Consultation fee must be a valid non-negative number." });
    return;
  }
  if (!timing) {
    res.status(400).json({ error: "Timing is required." });
    return;
  }
  const db = getDb();
  const dept = db.prepare("SELECT id FROM departments WHERE id = ?").get(departmentId);
  if (!dept) {
    res.status(400).json({ error: "Selected department does not exist." });
    return;
  }
  const existingUser = db.prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE").get(email);
  if (existingUser) {
    res.status(409).json({ error: "An account with this email already exists." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const uRes = db.prepare("INSERT INTO users (email, password_hash, role, full_name, mobile, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(email, hashPassword(password), "doctor", name, mobile, now);
    const dRes = db.prepare(
      `INSERT INTO doctors
         (user_id, name, email, department_id, qualification, experience_years, room_number, fees, timing, status, avatar_key, mobile, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(Number(uRes.lastInsertRowid), name, email, departmentId, qualification, Math.max(0, experienceYears), roomNumber, fees, timing, status, "", mobile, now);
    db.exec("COMMIT");
    const doctor = db.prepare(
      `SELECT d.*, dept.name AS department_name
         FROM doctors d JOIN departments dept ON dept.id = d.department_id
         WHERE d.id = ?`
    ).get(Number(dRes.lastInsertRowid));
    res.status(201).json({ doctor, message: "Doctor account added successfully." });
  } catch (err) {
    db.exec("ROLLBACK");
    console.error("Add doctor error:", err);
    res.status(500).json({ error: "Failed to create doctor account." });
  }
});
apiRouter.put("/doctors/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare("SELECT * FROM doctors WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Doctor not found." });
    return;
  }
  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? "");
  const departmentId = Number(req.body?.department_id);
  const qualification = safeStr(req.body?.qualification, 120) || "MBBS, MD";
  const experienceYears = Number(req.body?.experience_years ?? 5);
  const roomNumber = safeStr(req.body?.room_number, 30);
  const fees = Number(req.body?.fees);
  const timing = safeStr(req.body?.timing, 80);
  const status = req.body?.status === "On Leave" ? "On Leave" : "Available";
  const mobile = cleanDigits(req.body?.mobile);
  if (!name) {
    res.status(400).json({ error: "Doctor name is required." });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (password && password.length < 6) {
    res.status(400).json({ error: "New password must be at least 6 characters." });
    return;
  }
  if (!roomNumber) {
    res.status(400).json({ error: "Room number is required." });
    return;
  }
  if (!Number.isFinite(fees) || fees < 0) {
    res.status(400).json({ error: "Consultation fee must be a valid non-negative number." });
    return;
  }
  const emailConflict = db.prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id != ?").get(email, existing.user_id);
  if (emailConflict) {
    res.status(409).json({ error: "Another account already uses this email." });
    return;
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      `UPDATE doctors
       SET name = ?, email = ?, department_id = ?, qualification = ?, experience_years = ?,
           room_number = ?, fees = ?, timing = ?, status = ?, mobile = ?
       WHERE id = ?`
    ).run(name, email, departmentId, qualification, Math.max(0, experienceYears), roomNumber, fees, timing, status, mobile, id);
    if (password) {
      db.prepare("UPDATE users SET email = ?, full_name = ?, mobile = ?, password_hash = ? WHERE id = ?").run(
        email,
        name,
        mobile,
        hashPassword(password),
        existing.user_id
      );
    } else {
      db.prepare("UPDATE users SET email = ?, full_name = ?, mobile = ? WHERE id = ?").run(
        email,
        name,
        mobile,
        existing.user_id
      );
    }
    db.exec("COMMIT");
    const doctor = db.prepare(
      `SELECT d.*, dept.name AS department_name
         FROM doctors d JOIN departments dept ON dept.id = d.department_id
         WHERE d.id = ?`
    ).get(id);
    res.json({ doctor, message: "Doctor updated successfully." });
  } catch (err) {
    db.exec("ROLLBACK");
    console.error("Update doctor error:", err);
    res.status(500).json({ error: "Failed to update doctor." });
  }
});
apiRouter.delete("/doctors/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const doc = db.prepare("SELECT user_id FROM doctors WHERE id = ?").get(id);
  if (!doc) {
    res.status(404).json({ error: "Doctor not found." });
    return;
  }
  const billCount = db.prepare("SELECT COUNT(*) AS cnt FROM bills WHERE doctor_id = ?").get(id);
  if (Number(billCount.cnt) > 0) {
    res.status(409).json({
      error: "Cannot delete this doctor because billing records exist. Mark the doctor as On Leave instead."
    });
    return;
  }
  db.prepare("DELETE FROM users WHERE id = ?").run(doc.user_id);
  res.json({ message: "Doctor deleted successfully." });
});
apiRouter.get("/receptionists", requireAuth, requireRole("admin"), (_req, res) => {
  const db = getDb();
  const receptionists = db.prepare("SELECT * FROM receptionists ORDER BY id ASC").all();
  res.json({ receptionists });
});
apiRouter.post("/receptionists", requireAuth, requireRole("admin"), (req, res) => {
  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? "");
  const mobile = cleanDigits(req.body?.mobile);
  const shift = safeStr(req.body?.shift, 80) || "Morning (8 AM - 4 PM)";
  const status = req.body?.status === "Inactive" ? "Inactive" : "Active";
  if (!name) {
    res.status(400).json({ error: "Receptionist name is required." });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: "Mobile number must be at least 10 digits." });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters." });
    return;
  }
  const db = getDb();
  if (db.prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE").get(email)) {
    res.status(409).json({ error: "An account with this email already exists." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const uRes = db.prepare("INSERT INTO users (email, password_hash, role, full_name, mobile, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(email, hashPassword(password), "receptionist", name, mobile, now);
    const rRes = db.prepare("INSERT INTO receptionists (user_id, name, email, mobile, shift, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(Number(uRes.lastInsertRowid), name, email, mobile, shift, status, now);
    db.exec("COMMIT");
    const receptionist = db.prepare("SELECT * FROM receptionists WHERE id = ?").get(Number(rRes.lastInsertRowid));
    res.status(201).json({ receptionist, message: "Receptionist account created successfully." });
  } catch (err) {
    db.exec("ROLLBACK");
    console.error("Add receptionist error:", err);
    res.status(500).json({ error: "Failed to create receptionist account." });
  }
});
apiRouter.put("/receptionists/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare("SELECT * FROM receptionists WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Receptionist not found." });
    return;
  }
  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? "");
  const mobile = cleanDigits(req.body?.mobile);
  const shift = safeStr(req.body?.shift, 80) || "Morning (8 AM - 4 PM)";
  const status = req.body?.status === "Inactive" ? "Inactive" : "Active";
  if (!name) {
    res.status(400).json({ error: "Receptionist name is required." });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: "Mobile number must be at least 10 digits." });
    return;
  }
  if (password && password.length < 6) {
    res.status(400).json({ error: "New password must be at least 6 characters." });
    return;
  }
  const conflict = db.prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id != ?").get(email, existing.user_id);
  if (conflict) {
    res.status(409).json({ error: "Another account already uses this email." });
    return;
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE receptionists SET name = ?, email = ?, mobile = ?, shift = ?, status = ? WHERE id = ?").run(
      name,
      email,
      mobile,
      shift,
      status,
      id
    );
    if (password) {
      db.prepare("UPDATE users SET email = ?, full_name = ?, mobile = ?, password_hash = ? WHERE id = ?").run(
        email,
        name,
        mobile,
        hashPassword(password),
        existing.user_id
      );
    } else {
      db.prepare("UPDATE users SET email = ?, full_name = ?, mobile = ? WHERE id = ?").run(
        email,
        name,
        mobile,
        existing.user_id
      );
    }
    db.exec("COMMIT");
    const receptionist = db.prepare("SELECT * FROM receptionists WHERE id = ?").get(id);
    res.json({ receptionist, message: "Receptionist updated successfully." });
  } catch (err) {
    db.exec("ROLLBACK");
    console.error("Update receptionist error:", err);
    res.status(500).json({ error: "Failed to update receptionist." });
  }
});
apiRouter.delete("/receptionists/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const row = db.prepare("SELECT user_id FROM receptionists WHERE id = ?").get(id);
  if (!row) {
    res.status(404).json({ error: "Receptionist not found." });
    return;
  }
  db.prepare("DELETE FROM users WHERE id = ?").run(row.user_id);
  res.json({ message: "Receptionist deleted successfully." });
});
apiRouter.get("/admin/dashboard", requireAuth, requireRole("admin"), (_req, res) => {
  const db = getDb();
  const today = getTodayISO();
  const stats = db.prepare(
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
  ).get(today, today, today, today);
  const recentTokens = db.prepare(
    `SELECT t.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM tokens t
       JOIN patients p ON p.id = t.patient_id
       JOIN doctors d ON d.id = t.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE t.token_date = ?
       ORDER BY t.token_seq ASC
       LIMIT 10`
  ).all(today);
  const recentAppointments = db.prepare(
    `SELECT a.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, dept.name AS department_name
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       ORDER BY a.appointment_date DESC, a.time_slot ASC
       LIMIT 8`
  ).all();
  res.json({ stats, recentTokens, recentAppointments, today });
});
apiRouter.get("/patients/me", requireAuth, requireRole("patient"), (req, res) => {
  const db = getDb();
  const patient = db.prepare("SELECT * FROM patients WHERE user_id = ?").get(req.authUser.id);
  if (!patient) {
    res.status(404).json({ error: "Patient profile not found." });
    return;
  }
  res.json({ patient });
});
apiRouter.put("/patients/me", requireAuth, requireRole("patient"), (req, res) => {
  const name = safeStr(req.body?.name, 120);
  const age = Number(req.body?.age ?? 0);
  const gender = ["Male", "Female", "Other"].includes(req.body?.gender) ? req.body.gender : "Other";
  const mobile = cleanDigits(req.body?.mobile);
  const address = safeStr(req.body?.address, 260);
  const bloodGroup = safeStr(req.body?.blood_group, 15) || "Unknown";
  const problem = safeStr(req.body?.problem, 300);
  if (!name) {
    res.status(400).json({ error: "Full name is required." });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: "Mobile number must be at least 10 digits." });
    return;
  }
  if (!Number.isFinite(age) || age < 0 || age > 130) {
    res.status(400).json({ error: "Please enter a valid age." });
    return;
  }
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      `UPDATE patients
       SET name = ?, age = ?, gender = ?, mobile = ?, address = ?, blood_group = ?, problem = ?
       WHERE user_id = ?`
    ).run(name, Math.round(age), gender, mobile, address, bloodGroup, problem, req.authUser.id);
    db.prepare("UPDATE users SET full_name = ?, mobile = ? WHERE id = ?").run(name, mobile, req.authUser.id);
    db.exec("COMMIT");
  } catch {
    db.exec("ROLLBACK");
    res.status(500).json({ error: "Unable to update profile." });
    return;
  }
  const patient = db.prepare("SELECT * FROM patients WHERE user_id = ?").get(req.authUser.id);
  res.json({ patient, message: "Profile updated successfully." });
});
apiRouter.get("/patient/overview", requireAuth, requireRole("patient"), (req, res) => {
  const db = getDb();
  const patient = db.prepare("SELECT * FROM patients WHERE user_id = ?").get(req.authUser.id);
  if (!patient) {
    res.status(404).json({ error: "Patient profile not found." });
    return;
  }
  const pid = Number(patient.id);
  const appointments = db.prepare(
    `SELECT a.*, d.name AS doctor_name, d.room_number, d.fees, dept.name AS department_name
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN departments dept ON dept.id = a.department_id
       WHERE a.patient_id = ?
       ORDER BY a.appointment_date DESC, a.time_slot ASC`
  ).all(pid);
  const tokens = db.prepare(
    `SELECT t.*, d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM tokens t
       JOIN doctors d ON d.id = t.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE t.patient_id = ?
       ORDER BY t.token_date DESC, t.token_seq DESC`
  ).all(pid);
  const prescriptions = db.prepare(
    `SELECT rx.*, d.name AS doctor_name, dept.name AS department_name
       FROM prescriptions rx
       JOIN doctors d ON d.id = rx.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE rx.patient_id = ?
       ORDER BY rx.created_at DESC`
  ).all(pid).map(formatPrescription);
  const bills = db.prepare(
    `SELECT b.*, d.name AS doctor_name, dept.name AS department_name
       FROM bills b
       JOIN doctors d ON d.id = b.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE b.patient_id = ?
       ORDER BY b.created_at DESC`
  ).all(pid);
  res.json({ patient, appointments, tokens, prescriptions, bills });
});
apiRouter.get("/patients", requireAuth, requireRole("admin", "receptionist"), (req, res) => {
  const db = getDb();
  const q = safeStr(req.query.q, 100);
  if (q) {
    const like = `%${q}%`;
    const patients2 = db.prepare(
      `SELECT * FROM patients
         WHERE name LIKE ? OR mobile LIKE ? OR patient_code LIKE ? OR problem LIKE ?
         ORDER BY id DESC`
    ).all(like, like, like, like);
    res.json({ patients: patients2 });
    return;
  }
  const patients = db.prepare("SELECT * FROM patients ORDER BY id DESC").all();
  res.json({ patients });
});
apiRouter.post("/patients", requireAuth, requireRole("admin", "receptionist"), (req, res) => {
  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const age = Number(req.body?.age ?? 0);
  const gender = ["Male", "Female", "Other"].includes(req.body?.gender) ? req.body.gender : "Other";
  const mobile = cleanDigits(req.body?.mobile);
  const address = safeStr(req.body?.address, 260);
  const bloodGroup = safeStr(req.body?.blood_group, 15) || "Unknown";
  const problem = safeStr(req.body?.problem, 300);
  if (!name) {
    res.status(400).json({ error: "Patient name is required." });
    return;
  }
  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: "Mobile number must be at least 10 digits." });
    return;
  }
  if (!Number.isFinite(age) || age < 0 || age > 130) {
    res.status(400).json({ error: "Please enter a valid age." });
    return;
  }
  const db = getDb();
  const patientCode = generatePatientCode(db);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const result = db.prepare(
    `INSERT INTO patients (patient_code, user_id, name, email, age, gender, mobile, address, blood_group, problem, created_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(patientCode, name, email, Math.round(age), gender, mobile, address, bloodGroup, problem, now);
  const patient = db.prepare("SELECT * FROM patients WHERE id = ?").get(Number(result.lastInsertRowid));
  res.status(201).json({ patient, message: `Patient registered with ID ${patientCode}.` });
});
apiRouter.put("/patients/:id", requireAuth, requireRole("admin", "receptionist"), (req, res) => {
  const id = Number(req.params.id);
  const name = safeStr(req.body?.name, 120);
  const email = safeStr(req.body?.email, 160).toLowerCase();
  const age = Number(req.body?.age ?? 0);
  const gender = ["Male", "Female", "Other"].includes(req.body?.gender) ? req.body.gender : "Other";
  const mobile = cleanDigits(req.body?.mobile);
  const address = safeStr(req.body?.address, 260);
  const bloodGroup = safeStr(req.body?.blood_group, 15) || "Unknown";
  const problem = safeStr(req.body?.problem, 300);
  if (!name) {
    res.status(400).json({ error: "Patient name is required." });
    return;
  }
  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (mobile.length < 10) {
    res.status(400).json({ error: "Mobile number must be at least 10 digits." });
    return;
  }
  const db = getDb();
  const updateRes = db.prepare(
    `UPDATE patients
       SET name = ?, email = ?, age = ?, gender = ?, mobile = ?, address = ?, blood_group = ?, problem = ?
       WHERE id = ?`
  ).run(name, email, Math.round(age), gender, mobile, address, bloodGroup, problem, id);
  if (Number(updateRes.changes) === 0) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }
  const patient = db.prepare("SELECT * FROM patients WHERE id = ?").get(id);
  res.json({ patient, message: "Patient record updated successfully." });
});
apiRouter.delete("/patients/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const pat = db.prepare("SELECT user_id FROM patients WHERE id = ?").get(id);
  if (!pat) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }
  db.prepare("DELETE FROM patients WHERE id = ?").run(id);
  res.json({ message: "Patient record deleted successfully." });
});
apiRouter.get("/patients/:id/history", requireAuth, (req, res) => {
  const pid = Number(req.params.id);
  const user = req.authUser;
  const db = getDb();
  if (user.role === "patient" && user.patient_id !== pid) {
    res.status(403).json({ error: "Access Denied: You can only view your own medical history." });
    return;
  }
  if (user.role === "doctor") {
    if (!user.doctor_id || !getDoctorAssignedPatientCheck(user.doctor_id, pid)) {
      res.status(403).json({ error: "Access Denied: This patient is not assigned to you." });
      return;
    }
  }
  const patient = db.prepare("SELECT * FROM patients WHERE id = ?").get(pid);
  if (!patient) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }
  const appointments = db.prepare(
    `SELECT a.*, d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN departments dept ON dept.id = a.department_id
       WHERE a.patient_id = ?
       ORDER BY a.appointment_date DESC, a.time_slot ASC`
  ).all(pid);
  const tokens = db.prepare(
    `SELECT t.*, d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM tokens t
       JOIN doctors d ON d.id = t.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE t.patient_id = ?
       ORDER BY t.token_date DESC, t.token_seq DESC`
  ).all(pid);
  const prescriptions = db.prepare(
    `SELECT rx.*, d.name AS doctor_name, dept.name AS department_name
       FROM prescriptions rx
       JOIN doctors d ON d.id = rx.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE rx.patient_id = ?
       ORDER BY rx.created_at DESC`
  ).all(pid).map(formatPrescription);
  const bills = user.role === "doctor" ? [] : db.prepare(
    `SELECT b.*, d.name AS doctor_name, dept.name AS department_name
             FROM bills b
             JOIN doctors d ON d.id = b.doctor_id
             JOIN departments dept ON dept.id = d.department_id
             WHERE b.patient_id = ?
             ORDER BY b.created_at DESC`
  ).all(pid);
  res.json({ patient, appointments, tokens, prescriptions, bills });
});
apiRouter.get("/doctor/queue", requireAuth, requireRole("doctor"), (req, res) => {
  const doctorId = req.authUser.doctor_id;
  if (!doctorId) {
    res.status(404).json({ error: "Doctor profile not linked." });
    return;
  }
  const db = getDb();
  const today = getTodayISO();
  const doctor = db.prepare(
    `SELECT d.*, dept.name AS department_name
       FROM doctors d JOIN departments dept ON dept.id = d.department_id
       WHERE d.id = ?`
  ).get(doctorId);
  const tokens = db.prepare(
    `SELECT t.*, p.name AS patient_name, p.patient_code, p.age, p.gender, p.mobile, p.blood_group, p.problem,
              a.reason, a.time_slot
       FROM tokens t
       JOIN patients p ON p.id = t.patient_id
       LEFT JOIN appointments a ON a.id = t.appointment_id
       WHERE t.doctor_id = ? AND t.token_date = ?
       ORDER BY t.token_seq ASC`
  ).all(doctorId, today);
  const appointments = db.prepare(
    `SELECT a.*, p.name AS patient_name, p.patient_code, p.age, p.gender, p.mobile, p.blood_group, p.problem
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       WHERE a.doctor_id = ? AND a.appointment_date = ?
       ORDER BY a.time_slot ASC`
  ).all(doctorId, today);
  const allAppointments = db.prepare(
    `SELECT a.*, p.name AS patient_name, p.patient_code, p.age, p.gender, p.mobile, p.problem
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       WHERE a.doctor_id = ?
       ORDER BY a.appointment_date DESC, a.time_slot ASC`
  ).all(doctorId);
  const prescriptions = db.prepare(
    `SELECT rx.*, p.name AS patient_name, p.patient_code
       FROM prescriptions rx
       JOIN patients p ON p.id = rx.patient_id
       WHERE rx.doctor_id = ?
       ORDER BY rx.created_at DESC`
  ).all(doctorId).map(formatPrescription);
  res.json({ doctor, tokens, todayAppointments: appointments, allAppointments, prescriptions, today });
});
apiRouter.get("/doctor/patients", requireAuth, requireRole("doctor"), (req, res) => {
  const doctorId = req.authUser.doctor_id;
  if (!doctorId) {
    res.status(404).json({ error: "Doctor profile not linked." });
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
    const patients2 = db.prepare(`${baseQuery} AND (p.name LIKE ? OR p.mobile LIKE ? OR p.patient_code LIKE ?) ORDER BY p.id DESC`).all(doctorId, doctorId, doctorId, like, like, like);
    res.json({ patients: patients2 });
    return;
  }
  const patients = db.prepare(`${baseQuery} ORDER BY p.id DESC`).all(doctorId, doctorId, doctorId);
  res.json({ patients });
});
apiRouter.get("/appointments/slots", requireAuth, (req, res) => {
  const doctorId = Number(req.query.doctor_id);
  const date = safeStr(req.query.date, 20);
  if (!doctorId || !date) {
    res.json({ bookedSlots: [] });
    return;
  }
  const db = getDb();
  const rows = db.prepare(
    `SELECT time_slot FROM appointments
       WHERE doctor_id = ? AND appointment_date = ? AND status != 'Cancelled'`
  ).all(doctorId, date);
  res.json({ bookedSlots: rows.map((r) => r.time_slot) });
});
apiRouter.get("/appointments", requireAuth, (req, res) => {
  const user = req.authUser;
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
  const conds = [];
  const params = [];
  if (user.role === "patient") {
    conds.push("a.patient_id = ?");
    params.push(user.patient_id ?? -1);
  } else if (user.role === "doctor") {
    conds.push("a.doctor_id = ?");
    params.push(user.doctor_id ?? -1);
  }
  if (date) {
    conds.push("a.appointment_date = ?");
    params.push(date);
  }
  if (conds.length > 0) sql += ` WHERE ${conds.join(" AND ")}`;
  sql += " ORDER BY a.appointment_date DESC, a.time_slot ASC";
  res.json({ appointments: db.prepare(sql).all(...params) });
});
apiRouter.post("/appointments", requireAuth, requireRole("patient", "receptionist", "admin"), (req, res) => {
  const user = req.authUser;
  const db = getDb();
  const patientId = user.role === "patient" ? Number(user.patient_id) : Number(req.body?.patient_id);
  const doctorId = Number(req.body?.doctor_id);
  const appointmentDate = safeStr(req.body?.appointment_date, 20);
  const timeSlot = safeStr(req.body?.time_slot, 30);
  const reason = safeStr(req.body?.reason, 300);
  if (!patientId || !Number.isFinite(patientId)) {
    res.status(400).json({ error: "Please select a patient." });
    return;
  }
  if (!doctorId || !Number.isFinite(doctorId)) {
    res.status(400).json({ error: "Please select a doctor." });
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate)) {
    res.status(400).json({ error: "Please select a valid appointment date." });
    return;
  }
  if (!timeSlot) {
    res.status(400).json({ error: "Please select a time slot." });
    return;
  }
  const doctor = db.prepare("SELECT id, department_id, status, name FROM doctors WHERE id = ?").get(doctorId);
  if (!doctor) {
    res.status(404).json({ error: "Selected doctor was not found." });
    return;
  }
  if (doctor.status === "On Leave") {
    res.status(400).json({ error: `${doctor.name} is currently On Leave. Please choose another doctor.` });
    return;
  }
  const patient = db.prepare("SELECT id FROM patients WHERE id = ?").get(patientId);
  if (!patient) {
    res.status(404).json({ error: "Selected patient was not found." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db.prepare(
      `SELECT id FROM appointments
         WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? AND status != 'Cancelled'`
    ).get(doctorId, appointmentDate, timeSlot);
    if (existing) {
      db.exec("ROLLBACK");
      res.status(409).json({
        error: `Slot unavailable: ${doctor.name} is already booked on ${appointmentDate} at ${timeSlot}. Please pick another slot.`
      });
      return;
    }
    const ins = db.prepare(
      `INSERT INTO appointments (patient_id, doctor_id, department_id, appointment_date, time_slot, reason, status, created_by_user_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Scheduled', ?, ?)`
    ).run(patientId, doctorId, doctor.department_id, appointmentDate, timeSlot, reason, user.id, now);
    if (reason) {
      db.prepare("UPDATE patients SET problem = ? WHERE id = ? AND (problem IS NULL OR problem = '')").run(reason, patientId);
    }
    db.exec("COMMIT");
    const appointment = db.prepare(
      `SELECT a.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, d.room_number, d.fees, dept.name AS department_name
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         JOIN departments dept ON dept.id = a.department_id
         WHERE a.id = ?`
    ).get(Number(ins.lastInsertRowid));
    res.status(201).json({ appointment, message: "Appointment booked successfully." });
  } catch (err) {
    db.exec("ROLLBACK");
    const msg = String(err?.message || "");
    if (msg.includes("UNIQUE")) {
      res.status(409).json({ error: "This doctor is already booked for the selected date and time slot." });
      return;
    }
    console.error("Appointment booking error:", err);
    res.status(500).json({ error: "Failed to book appointment." });
  }
});
apiRouter.patch("/appointments/:id/status", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? "");
  const user = req.authUser;
  if (!["Scheduled", "Completed", "Cancelled"].includes(status)) {
    res.status(400).json({ error: "Invalid appointment status." });
    return;
  }
  const db = getDb();
  const appt = db.prepare("SELECT * FROM appointments WHERE id = ?").get(id);
  if (!appt) {
    res.status(404).json({ error: "Appointment not found." });
    return;
  }
  if (user.role === "patient") {
    if (appt.patient_id !== user.patient_id || status !== "Cancelled") {
      res.status(403).json({ error: "Access Denied: You can only cancel your own appointment." });
      return;
    }
  } else if (user.role === "doctor") {
    if (appt.doctor_id !== user.doctor_id) {
      res.status(403).json({ error: "Access Denied: You can only update your own appointments." });
      return;
    }
  }
  db.prepare("UPDATE appointments SET status = ? WHERE id = ?").run(status, id);
  const updated = db.prepare("SELECT * FROM appointments WHERE id = ?").get(id);
  res.json({ appointment: updated, message: `Appointment marked as ${status}.` });
});
apiRouter.get("/tokens", requireAuth, (req, res) => {
  const user = req.authUser;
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
  const params = [date];
  if (user.role === "patient") {
    sql += " AND t.patient_id = ?";
    params.push(user.patient_id ?? -1);
  } else if (user.role === "doctor") {
    sql += " AND t.doctor_id = ?";
    params.push(user.doctor_id ?? -1);
  }
  sql += " ORDER BY t.token_seq ASC";
  const tokens = db.prepare(sql).all(...params);
  res.json({ tokens, date });
});
apiRouter.post("/tokens", requireAuth, requireRole("receptionist", "admin"), (req, res) => {
  const patientId = Number(req.body?.patient_id);
  const doctorId = Number(req.body?.doctor_id);
  const appointmentId = req.body?.appointment_id ? Number(req.body.appointment_id) : null;
  const tokenDate = safeStr(req.body?.token_date, 20) || getTodayISO();
  if (!patientId || !doctorId) {
    res.status(400).json({ error: "Please select both patient and doctor." });
    return;
  }
  const db = getDb();
  const patient = db.prepare("SELECT id FROM patients WHERE id = ?").get(patientId);
  const doctor = db.prepare("SELECT id FROM doctors WHERE id = ?").get(doctorId);
  if (!patient || !doctor) {
    res.status(404).json({ error: "Patient or doctor not found." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const seqRow = db.prepare("SELECT MAX(token_seq) AS max_seq FROM tokens WHERE token_date = ?").get(tokenDate);
    const nextSeq = (seqRow?.max_seq ? Number(seqRow.max_seq) : 0) + 1;
    const tokenNumber = `T-${nextSeq}`;
    const ins = db.prepare(
      `INSERT INTO tokens (token_number, token_seq, token_date, patient_id, doctor_id, appointment_id, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Waiting', ?)`
    ).run(tokenNumber, nextSeq, tokenDate, patientId, doctorId, appointmentId, now);
    db.exec("COMMIT");
    const token = db.prepare(
      `SELECT t.*, p.name AS patient_name, p.patient_code, p.mobile AS patient_mobile,
                d.name AS doctor_name, d.room_number, dept.name AS department_name
         FROM tokens t
         JOIN patients p ON p.id = t.patient_id
         JOIN doctors d ON d.id = t.doctor_id
         JOIN departments dept ON dept.id = d.department_id
         WHERE t.id = ?`
    ).get(Number(ins.lastInsertRowid));
    res.status(201).json({ token, message: `Token ${tokenNumber} generated successfully.` });
  } catch (err) {
    db.exec("ROLLBACK");
    console.error("Generate token error:", err);
    res.status(500).json({ error: "Failed to generate OPD token." });
  }
});
apiRouter.post("/tokens/next", requireAuth, requireRole("receptionist", "admin"), (req, res) => {
  const db = getDb();
  const tokenDate = safeStr(req.body?.token_date, 20) || getTodayISO();
  const doctorId = req.body?.doctor_id ? Number(req.body.doctor_id) : null;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.exec("BEGIN IMMEDIATE");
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
    const nextRow = doctorId ? db.prepare(
      `SELECT id, token_number FROM tokens
             WHERE token_date = ? AND doctor_id = ? AND status = 'Waiting'
             ORDER BY token_seq ASC LIMIT 1`
    ).get(tokenDate, doctorId) : db.prepare(
      `SELECT id, token_number FROM tokens
             WHERE token_date = ? AND status = 'Waiting'
             ORDER BY token_seq ASC LIMIT 1`
    ).get(tokenDate);
    if (!nextRow) {
      db.exec("COMMIT");
      res.json({ token: null, message: "No waiting tokens left in the queue." });
      return;
    }
    db.prepare(`UPDATE tokens SET status = 'Serving', called_at = ? WHERE id = ?`).run(now, nextRow.id);
    db.exec("COMMIT");
    const token = db.prepare(
      `SELECT t.*, p.name AS patient_name, p.patient_code, p.mobile AS patient_mobile,
                d.name AS doctor_name, d.room_number, dept.name AS department_name
         FROM tokens t
         JOIN patients p ON p.id = t.patient_id
         JOIN doctors d ON d.id = t.doctor_id
         JOIN departments dept ON dept.id = d.department_id
         WHERE t.id = ?`
    ).get(nextRow.id);
    res.json({ token, message: `Now serving ${nextRow.token_number}.` });
  } catch (err) {
    db.exec("ROLLBACK");
    console.error("Next token error:", err);
    res.status(500).json({ error: "Failed to advance queue." });
  }
});
apiRouter.patch("/tokens/:id/status", requireAuth, requireRole("doctor", "receptionist", "admin"), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? "");
  const user = req.authUser;
  if (!["Waiting", "Serving", "Done"].includes(status)) {
    res.status(400).json({ error: "Status must be Waiting, Serving, or Done." });
    return;
  }
  const db = getDb();
  const tok = db.prepare("SELECT * FROM tokens WHERE id = ?").get(id);
  if (!tok) {
    res.status(404).json({ error: "Token not found." });
    return;
  }
  if (user.role === "doctor" && tok.doctor_id !== user.doctor_id) {
    res.status(403).json({ error: "Access Denied: You can only update your own patients\u2019 tokens." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    if (status === "Serving") {
      db.prepare("UPDATE tokens SET status = 'Serving', called_at = ? WHERE id = ?").run(now, id);
    } else if (status === "Done") {
      db.prepare("UPDATE tokens SET status = 'Done', completed_at = ? WHERE id = ?").run(now, id);
      if (tok.appointment_id) {
        db.prepare("UPDATE appointments SET status = 'Completed' WHERE id = ?").run(tok.appointment_id);
      }
    } else {
      db.prepare("UPDATE tokens SET status = 'Waiting' WHERE id = ?").run(id);
    }
    db.exec("COMMIT");
  } catch {
    db.exec("ROLLBACK");
    res.status(500).json({ error: "Failed to update token status." });
    return;
  }
  const updated = db.prepare(
    `SELECT t.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, d.room_number
       FROM tokens t
       JOIN patients p ON p.id = t.patient_id
       JOIN doctors d ON d.id = t.doctor_id
       WHERE t.id = ?`
  ).get(id);
  res.json({ token: updated, message: `Token ${tok.token_number} marked as ${status}.` });
});
apiRouter.post("/prescriptions", requireAuth, requireRole("doctor", "admin"), (req, res) => {
  const user = req.authUser;
  const db = getDb();
  const patientId = Number(req.body?.patient_id);
  const doctorId = user.role === "doctor" ? Number(user.doctor_id) : Number(req.body?.doctor_id);
  const appointmentId = req.body?.appointment_id ? Number(req.body.appointment_id) : null;
  const tokenId = req.body?.token_id ? Number(req.body.token_id) : null;
  const diagnosis = safeStr(req.body?.diagnosis, 500);
  const notes = safeStr(req.body?.notes, 600);
  const nextVisitDate = safeStr(req.body?.next_visit_date, 20) || null;
  const rawMedicines = Array.isArray(req.body?.medicines) ? req.body.medicines : [];
  if (!patientId || !doctorId) {
    res.status(400).json({ error: "Patient and doctor are required." });
    return;
  }
  if (!diagnosis) {
    res.status(400).json({ error: "Diagnosis is required." });
    return;
  }
  if (user.role === "doctor" && !getDoctorAssignedPatientCheck(doctorId, patientId)) {
    res.status(403).json({ error: "Access Denied: You can only write prescriptions for your own patients." });
    return;
  }
  const medicines = rawMedicines.map((m) => ({
    name: safeStr(m?.name, 120),
    dosage: safeStr(m?.dosage, 120),
    duration: safeStr(m?.duration, 60)
  })).filter((m) => m.name.length > 0);
  if (medicines.length === 0) {
    res.status(400).json({ error: "Please add at least one medicine to the prescription." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const ins = db.prepare(
    `INSERT INTO prescriptions (patient_id, doctor_id, appointment_id, token_id, diagnosis, medicines_json, notes, next_visit_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(patientId, doctorId, appointmentId, tokenId, diagnosis, JSON.stringify(medicines), notes, nextVisitDate, now);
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
  const row = db.prepare(
    `SELECT rx.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, dept.name AS department_name
       FROM prescriptions rx
       JOIN patients p ON p.id = rx.patient_id
       JOIN doctors d ON d.id = rx.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE rx.id = ?`
  ).get(Number(ins.lastInsertRowid));
  res.status(201).json({
    prescription: formatPrescription(row),
    message: "Prescription saved successfully."
  });
});
apiRouter.get("/bills", requireAuth, requireRole("receptionist", "admin"), (req, res) => {
  const db = getDb();
  const q = safeStr(req.query.q, 100);
  const status = safeStr(req.query.status, 20);
  const conds = [];
  const params = [];
  if (q) {
    const like = `%${q}%`;
    conds.push("(b.bill_number LIKE ? OR p.name LIKE ? OR p.patient_code LIKE ? OR p.mobile LIKE ?)");
    params.push(like, like, like, like);
  }
  if (status === "Paid" || status === "Unpaid") {
    conds.push("b.payment_status = ?");
    params.push(status);
  }
  const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
  const bills = db.prepare(
    `SELECT b.*, p.name AS patient_name, p.patient_code, p.mobile AS patient_mobile,
              d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM bills b
       JOIN patients p ON p.id = b.patient_id
       JOIN doctors d ON d.id = b.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       ${where}
       ORDER BY b.id DESC`
  ).all(...params);
  res.json({ bills });
});
apiRouter.post("/bills", requireAuth, requireRole("receptionist", "admin"), (req, res) => {
  const patientId = Number(req.body?.patient_id);
  const doctorId = Number(req.body?.doctor_id);
  const appointmentId = req.body?.appointment_id ? Number(req.body.appointment_id) : null;
  const medicineFee = Number(req.body?.medicine_fee ?? 0);
  const testFee = Number(req.body?.test_fee ?? 0);
  const paymentStatus = req.body?.payment_status === "Paid" ? "Paid" : "Unpaid";
  const paymentMethod = safeStr(req.body?.payment_method, 30) || (paymentStatus === "Paid" ? "Cash" : "Pending");
  const notes = safeStr(req.body?.notes, 300);
  if (!patientId || !doctorId) {
    res.status(400).json({ error: "Please select both patient and doctor." });
    return;
  }
  if (!Number.isFinite(medicineFee) || medicineFee < 0 || !Number.isFinite(testFee) || testFee < 0) {
    res.status(400).json({ error: "Fees must be valid non-negative numbers." });
    return;
  }
  const db = getDb();
  const patient = db.prepare("SELECT id FROM patients WHERE id = ?").get(patientId);
  const doctor = db.prepare("SELECT id, fees FROM doctors WHERE id = ?").get(doctorId);
  if (!patient || !doctor) {
    res.status(404).json({ error: "Patient or doctor not found." });
    return;
  }
  const consultationFee = Number(doctor.fees);
  const totalAmount = Math.round((consultationFee + medicineFee + testFee) * 100) / 100;
  const billNumber = generateBillNumber(db);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const today = getTodayISO();
  const ins = db.prepare(
    `INSERT INTO bills (bill_number, patient_id, doctor_id, appointment_id, consultation_fee, medicine_fee, test_fee, total_amount, payment_status, payment_method, notes, bill_date, paid_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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
    paymentStatus === "Paid" ? now : null,
    now
  );
  const bill = db.prepare(
    `SELECT b.*, p.name AS patient_name, p.patient_code, p.mobile AS patient_mobile,
              d.name AS doctor_name, d.room_number, dept.name AS department_name
       FROM bills b
       JOIN patients p ON p.id = b.patient_id
       JOIN doctors d ON d.id = b.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE b.id = ?`
  ).get(Number(ins.lastInsertRowid));
  res.status(201).json({ bill, message: `Bill ${billNumber} created successfully.` });
});
apiRouter.patch("/bills/:id/pay", requireAuth, requireRole("receptionist", "admin"), (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.payment_status === "Unpaid" ? "Unpaid" : "Paid";
  const method = safeStr(req.body?.payment_method, 30) || (status === "Paid" ? "Cash" : "Pending");
  const db = getDb();
  const upd = db.prepare("UPDATE bills SET payment_status = ?, payment_method = ?, paid_at = ? WHERE id = ?").run(status, method, status === "Paid" ? (/* @__PURE__ */ new Date()).toISOString() : null, id);
  if (Number(upd.changes) === 0) {
    res.status(404).json({ error: "Bill not found." });
    return;
  }
  const bill = db.prepare(
    `SELECT b.*, p.name AS patient_name, p.patient_code, d.name AS doctor_name, dept.name AS department_name
       FROM bills b
       JOIN patients p ON p.id = b.patient_id
       JOIN doctors d ON d.id = b.doctor_id
       JOIN departments dept ON dept.id = d.department_id
       WHERE b.id = ?`
  ).get(id);
  res.json({ bill, message: `Bill marked as ${status}.` });
});
apiRouter.delete("/bills/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare("DELETE FROM bills WHERE id = ?").run(id);
  res.json({ message: "Bill deleted successfully." });
});
apiRouter.get("/medicines", requireAuth, requireRole("admin", "doctor", "receptionist"), (req, res) => {
  const db = getDb();
  const q = safeStr(req.query.q, 100);
  if (q) {
    const like = `%${q}%`;
    const medicines2 = db.prepare("SELECT * FROM medicines WHERE name LIKE ? OR category LIKE ? OR manufacturer LIKE ? ORDER BY name ASC").all(like, like, like);
    res.json({ medicines: medicines2 });
    return;
  }
  const medicines = db.prepare("SELECT * FROM medicines ORDER BY name ASC").all();
  res.json({ medicines });
});
apiRouter.post("/medicines", requireAuth, requireRole("admin"), (req, res) => {
  const name = safeStr(req.body?.name, 140);
  const category = safeStr(req.body?.category, 60) || "Tablet";
  const stock = Number(req.body?.stock ?? 0);
  const lowStockThreshold = Number(req.body?.low_stock_threshold ?? 20);
  const unitPrice = Number(req.body?.unit_price ?? 0);
  const manufacturer = safeStr(req.body?.manufacturer, 120);
  if (!name) {
    res.status(400).json({ error: "Medicine name is required." });
    return;
  }
  if (!Number.isFinite(stock) || stock < 0) {
    res.status(400).json({ error: "Stock quantity must be 0 or higher." });
    return;
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    res.status(400).json({ error: "Price must be 0 or higher." });
    return;
  }
  const db = getDb();
  try {
    const ins = db.prepare(
      `INSERT INTO medicines (name, category, stock, low_stock_threshold, unit_price, manufacturer, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(name, category, Math.round(stock), Math.max(0, Math.round(lowStockThreshold)), unitPrice, manufacturer, (/* @__PURE__ */ new Date()).toISOString());
    const medicine = db.prepare("SELECT * FROM medicines WHERE id = ?").get(Number(ins.lastInsertRowid));
    res.status(201).json({ medicine, message: "Medicine added successfully." });
  } catch {
    res.status(409).json({ error: "A medicine with this name already exists." });
  }
});
apiRouter.put("/medicines/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const name = safeStr(req.body?.name, 140);
  const category = safeStr(req.body?.category, 60) || "Tablet";
  const stock = Number(req.body?.stock ?? 0);
  const lowStockThreshold = Number(req.body?.low_stock_threshold ?? 20);
  const unitPrice = Number(req.body?.unit_price ?? 0);
  const manufacturer = safeStr(req.body?.manufacturer, 120);
  if (!name) {
    res.status(400).json({ error: "Medicine name is required." });
    return;
  }
  if (!Number.isFinite(stock) || stock < 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
    res.status(400).json({ error: "Stock and price must be non-negative numbers." });
    return;
  }
  const db = getDb();
  try {
    const upd = db.prepare(
      `UPDATE medicines
         SET name = ?, category = ?, stock = ?, low_stock_threshold = ?, unit_price = ?, manufacturer = ?, updated_at = ?
         WHERE id = ?`
    ).run(name, category, Math.round(stock), Math.max(0, Math.round(lowStockThreshold)), unitPrice, manufacturer, (/* @__PURE__ */ new Date()).toISOString(), id);
    if (Number(upd.changes) === 0) {
      res.status(404).json({ error: "Medicine not found." });
      return;
    }
    const medicine = db.prepare("SELECT * FROM medicines WHERE id = ?").get(id);
    res.json({ medicine, message: "Medicine updated successfully." });
  } catch {
    res.status(409).json({ error: "Medicine name is already used by another item." });
  }
});
apiRouter.delete("/medicines/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare("DELETE FROM medicines WHERE id = ?").run(id);
  res.json({ message: "Medicine deleted successfully." });
});
apiRouter.get("/reports/search", requireAuth, requireRole("admin", "receptionist"), (req, res) => {
  const q = safeStr(req.query.q, 100);
  const db = getDb();
  if (!q) {
    const patients2 = db.prepare("SELECT * FROM patients ORDER BY id DESC LIMIT 20").all();
    res.json({ patients: patients2 });
    return;
  }
  const like = `%${q}%`;
  const patients = db.prepare(
    `SELECT * FROM patients
       WHERE name LIKE ? OR mobile LIKE ? OR patient_code LIKE ?
       ORDER BY id DESC`
  ).all(like, like, like);
  res.json({ patients });
});

// server/app.ts
function createApiApp() {
  getDb();
  const app2 = express2();
  app2.disable("x-powered-by");
  app2.set("trust proxy", 1);
  app2.use(express2.json({ limit: "1mb" }));
  const allowedOrigin = (process.env.ALLOWED_ORIGIN || "").trim();
  if (allowedOrigin) {
    const allowedList = allowedOrigin.split(",").map((s) => s.trim()).filter(Boolean);
    app2.use((req, res, next) => {
      const origin = String(req.headers.origin || "");
      if (origin && allowedList.includes(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      }
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
      next();
    });
  }
  app2.use("/api", apiRouter);
  app2.use("/", (req, res, next) => {
    if (req.path.startsWith("/auth/") || req.path.startsWith("/public/") || req.path.startsWith("/hospital/") || req.path.startsWith("/admin/") || req.path.startsWith("/doctor/") || req.path.startsWith("/patient/") || req.path.startsWith("/patients") || req.path.startsWith("/doctors") || req.path.startsWith("/receptionists") || req.path.startsWith("/departments") || req.path.startsWith("/appointments") || req.path.startsWith("/tokens") || req.path.startsWith("/prescriptions") || req.path.startsWith("/bills") || req.path.startsWith("/medicines") || req.path.startsWith("/reports/")) {
      apiRouter(req, res, next);
      return;
    }
    next();
  });
  app2.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  return app2;
}

// server/vercel-handler.ts
var app = createApiApp();
var vercel_handler_default = app;
export {
  vercel_handler_default as default
};
