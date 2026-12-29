export type UserRole = 'patient' | 'doctor' | 'receptionist' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  full_name: string;
  mobile: string;
  doctor_id: number | null;
  patient_id: number | null;
  receptionist_id: number | null;
}

export interface HospitalSettings {
  id: number;
  hospital_name: string;
  emergency_number: string;
  general_phone: string;
  email: string;
  address: string;
  opd_hours: string;
  updated_at: string;
}

export interface Department {
  id: number;
  name: string;
  description: string;
  floor: string;
  default_fee: number;
  doctor_count?: number;
}

export interface Doctor {
  id: number;
  user_id?: number;
  name: string;
  email?: string;
  mobile?: string;
  department_id: number;
  department_name: string;
  qualification: string;
  experience_years: number;
  room_number: string;
  fees: number;
  timing: string;
  status: 'Available' | 'On Leave';
  avatar_key: string;
}

export interface Receptionist {
  id: number;
  user_id: number;
  name: string;
  email: string;
  mobile: string;
  shift: string;
  status: 'Active' | 'Inactive';
  created_at: string;
}

export interface Patient {
  id: number;
  patient_code: string;
  user_id: number | null;
  name: string;
  email: string;
  age: number;
  gender: 'Male' | 'Female' | 'Other';
  mobile: string;
  address: string;
  blood_group: string;
  problem: string;
  created_at: string;
}

export interface Appointment {
  id: number;
  patient_id: number;
  patient_name?: string;
  patient_code?: string;
  patient_mobile?: string;
  age?: number;
  gender?: string;
  problem?: string;
  doctor_id: number;
  doctor_name?: string;
  room_number?: string;
  fees?: number;
  department_id: number;
  department_name?: string;
  appointment_date: string;
  time_slot: string;
  reason: string;
  status: 'Scheduled' | 'Completed' | 'Cancelled';
  created_at: string;
}

export interface OpdToken {
  id: number;
  token_number: string;
  token_seq: number;
  token_date: string;
  patient_id: number;
  patient_name?: string;
  patient_code?: string;
  patient_mobile?: string;
  age?: number;
  gender?: string;
  blood_group?: string;
  problem?: string;
  reason?: string;
  time_slot?: string;
  doctor_id: number;
  doctor_name?: string;
  room_number?: string;
  department_name?: string;
  appointment_id: number | null;
  status: 'Waiting' | 'Serving' | 'Done';
  called_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface MedicineItem {
  name: string;
  dosage: string;
  duration: string;
}

export interface Prescription {
  id: number;
  patient_id: number;
  patient_name?: string;
  patient_code?: string;
  doctor_id: number;
  doctor_name?: string;
  department_name?: string;
  appointment_id: number | null;
  token_id: number | null;
  diagnosis: string;
  medicines: MedicineItem[];
  notes: string;
  next_visit_date: string | null;
  created_at: string;
}

export interface Bill {
  id: number;
  bill_number: string;
  patient_id: number;
  patient_name?: string;
  patient_code?: string;
  patient_mobile?: string;
  doctor_id: number;
  doctor_name?: string;
  room_number?: string;
  department_name?: string;
  appointment_id: number | null;
  consultation_fee: number;
  medicine_fee: number;
  test_fee: number;
  total_amount: number;
  payment_status: 'Paid' | 'Unpaid';
  payment_method: string;
  notes: string;
  bill_date: string;
  paid_at: string | null;
  created_at: string;
}

export interface Medicine {
  id: number;
  name: string;
  category: string;
  stock: number;
  low_stock_threshold: number;
  unit_price: number;
  manufacturer: string;
  updated_at: string;
}

export interface PatientHistory {
  patient: Patient;
  appointments: Appointment[];
  tokens: OpdToken[];
  prescriptions: Prescription[];
  bills: Bill[];
}

export const TIME_SLOTS = [
  '09:00 AM',
  '09:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '12:00 PM',
  '02:00 PM',
  '02:30 PM',
  '03:00 PM',
  '03:30 PM',
  '04:00 PM',
  '04:30 PM',
  '05:00 PM',
];

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];

export function getTodayISO(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatCurrency(amount: number | undefined | null): string {
  const n = Number(amount ?? 0);
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function formatDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const clean = dateStr.slice(0, 10);
  const d = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function roleHomePath(role: UserRole): string {
  switch (role) {
    case 'admin':
      return '/admin';
    case 'doctor':
      return '/doctor';
    case 'receptionist':
      return '/receptionist';
    case 'patient':
    default:
      return '/patient';
  }
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  doctor: 'Doctor',
  receptionist: 'Receptionist',
  patient: 'Patient',
};
