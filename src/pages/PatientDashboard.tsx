import React, { useCallback, useEffect, useState } from 'react';
import { Route, Routes, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarPlus,
  Ticket,
  FileText,
  Receipt,
  UserCircle,
  Printer,
  Save,
} from 'lucide-react';
import { DashboardLayout, type SidebarItem } from '../components/layout/DashboardLayout';
import {
  btnGreen,
  btnPrimary,
  EmptyState,
  FormError,
  inputClass,
  KpiCard,
  StatusBadge,
  textareaClass,
} from '../components/ui/Common';
import { AppointmentsModule } from '../components/modules/AppointmentsModule';
import type { Appointment, Bill, OpdToken, Patient, Prescription } from '../types/hms';
import { BLOOD_GROUPS, formatCurrency, formatDateShort } from '../types/hms';
import { apiRequest } from '../utils/api';
import { useToast } from '../context/ToastContext';

const PATIENT_NAV: SidebarItem[] = [
  { to: '/patient', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" />, end: true },
  { to: '/patient/book', label: 'Book Appointment', icon: <CalendarPlus className="w-4 h-4" /> },
  { to: '/patient/visits', label: 'My Appointments & Tokens', icon: <Ticket className="w-4 h-4" /> },
  { to: '/patient/prescriptions', label: 'Prescriptions & Reports', icon: <FileText className="w-4 h-4" /> },
  { to: '/patient/bills', label: 'My Bills', icon: <Receipt className="w-4 h-4" /> },
  { to: '/patient/profile', label: 'My Profile', icon: <UserCircle className="w-4 h-4" /> },
];

interface PatientOverviewData {
  patient: Patient;
  appointments: Appointment[];
  tokens: OpdToken[];
  prescriptions: Prescription[];
  bills: Bill[];
}

function PatientContent({ section }: { section: 'overview' | 'visits' | 'prescriptions' | 'bills' | 'profile' }) {
  const { showSuccess, showError } = useToast();
  const [data, setData] = useState<PatientOverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  const [profileForm, setProfileForm] = useState({
    name: '',
    age: '',
    gender: 'Other' as 'Male' | 'Female' | 'Other',
    mobile: '',
    address: '',
    blood_group: 'Unknown',
    problem: '',
  });
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [savingProfile, setSavingProfile] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<PatientOverviewData>('/api/patient/overview');
      setData(res);
      setProfileForm({
        name: res.patient.name,
        age: String(res.patient.age || ''),
        gender: res.patient.gender,
        mobile: res.patient.mobile,
        address: res.patient.address || '',
        blood_group: res.patient.blood_group || 'Unknown',
        problem: res.patient.problem || '',
      });
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to load your records.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!profileForm.name.trim()) errs.name = 'Full name is required.';
    const digits = profileForm.mobile.replace(/\D/g, '');
    if (digits.length < 10) errs.mobile = 'Mobile number must be at least 10 digits.';
    setProfileErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingProfile(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/patients/me', {
        method: 'PUT',
        body: JSON.stringify({
          ...profileForm,
          age: Number(profileForm.age || 0),
          mobile: digits,
        }),
      });
      showSuccess(res.message);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Loading your health portal...
      </div>
    );
  }

  if (section === 'overview' && data) {
    const activeToken = data.tokens.find((t) => t.status === 'Serving' || t.status === 'Waiting');
    const unpaidTotal = data.bills
      .filter((b) => b.payment_status === 'Unpaid')
      .reduce((acc, b) => acc + Number(b.total_amount), 0);

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#0F766E]">Patient ID: <span className="font-mono font-bold">{data.patient.patient_code}</span></p>
            <h2 className="text-2xl font-bold text-slate-900 font-display mt-1">Hello, {data.patient.name}</h2>
            <p className="text-sm text-slate-600 mt-0.5">
              View only your own appointments, live tokens, prescriptions, reports, and bills.
            </p>
          </div>
          <Link to="/patient/book" className={btnGreen}>
            <CalendarPlus className="w-4 h-4" />
            Book Appointment
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Active Token"
            value={activeToken ? activeToken.token_number : 'None'}
            subtext={activeToken ? `${activeToken.status} · Room ${activeToken.room_number}` : 'No active queue token'}
            accent="blue"
          />
          <KpiCard label="My Appointments" value={data.appointments.length} accent="green" />
          <KpiCard label="Prescriptions" value={data.prescriptions.length} accent="slate" />
          <KpiCard label="Unpaid Bills" value={formatCurrency(unpaidTotal)} accent={unpaidTotal > 0 ? 'red' : 'green'} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-base font-bold text-slate-900 font-display">Upcoming Appointments</h3>
              <Link to="/patient/visits" className="text-xs font-semibold text-[#0B4F8C] hover:underline">
                See all
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data.appointments.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No appointments booked yet.</p>
              ) : (
                data.appointments.slice(0, 4).map((a) => (
                  <div key={a.id} className="px-5 py-3 flex justify-between items-center text-sm">
                    <div>
                      <p className="font-semibold text-slate-900">{a.doctor_name}</p>
                      <p className="text-xs text-slate-500">
                        {formatDateShort(a.appointment_date)} at {a.time_slot} · Room {a.room_number}
                      </p>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-base font-bold text-slate-900 font-display">Recent Prescriptions</h3>
              <Link to="/patient/prescriptions" className="text-xs font-semibold text-[#0B4F8C] hover:underline">
                See all
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data.prescriptions.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No prescriptions available yet.</p>
              ) : (
                data.prescriptions.slice(0, 3).map((rx) => (
                  <div key={rx.id} className="px-5 py-3 text-sm">
                    <p className="font-semibold text-slate-900">{rx.diagnosis}</p>
                    <p className="text-xs text-slate-500">
                      {rx.doctor_name} · {formatDateShort(rx.created_at)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'visits' && data) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900 font-display">My OPD Tokens</h2>
          </div>
          {data.tokens.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No OPD tokens issued yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.tokens.map((t) => (
                <div key={t.id} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-bold text-slate-900">
                      <span className="font-mono text-lg text-[#0B4F8C] mr-3">{t.token_number}</span>
                      {t.doctor_name}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatDateShort(t.token_date)} · Room {t.room_number} · {t.department_name}
                    </p>
                  </div>
                  <StatusBadge status={t.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <AppointmentsModule />
      </div>
    );
  }

  if (section === 'prescriptions' && data) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end no-print">
          <button type="button" onClick={() => window.print()} className={btnPrimary}>
            <Printer className="w-4 h-4" />
            Print My Records
          </button>
        </div>
        <div className="printable-area space-y-4">
          {data.prescriptions.length === 0 ? (
            <EmptyState
              title="No prescriptions yet"
              description="After your doctor consultation, diagnoses and prescriptions will appear here."
            />
          ) : (
            data.prescriptions.map((rx) => (
              <div key={rx.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <div className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <p className="text-lg font-bold text-slate-900 font-display">{rx.diagnosis}</p>
                    <p className="text-sm text-[#0B4F8C]">{rx.doctor_name} · {rx.department_name}</p>
                  </div>
                  <span className="text-xs text-slate-500">{formatDateShort(rx.created_at)}</span>
                </div>
                <ul className="space-y-1.5 text-sm text-slate-800 list-disc list-inside">
                  {rx.medicines.map((m, i) => (
                    <li key={i}>
                      <strong>{m.name}</strong> — {m.dosage} ({m.duration})
                    </li>
                  ))}
                </ul>
                {rx.notes && <p className="text-sm text-slate-600"><strong>Advice:</strong> {rx.notes}</p>}
                {rx.next_visit_date && (
                  <p className="text-sm font-semibold text-[#0F766E]">
                    Next Visit Date: {formatDateShort(rx.next_visit_date)}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (section === 'bills' && data) {
    return (
      <div className="space-y-4">
        {data.bills.length === 0 ? (
          <EmptyState title="No bills yet" description="Your consultation and lab invoices will appear here." />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Bill #</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Doctor</th>
                    <th className="px-4 py-3 text-right">Consult</th>
                    <th className="px-4 py-3 text-right">Medicine</th>
                    <th className="px-4 py-3 text-right">Tests</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.bills.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-[#0B4F8C]">{b.bill_number}</td>
                      <td className="px-4 py-3 text-slate-600">{formatDateShort(b.bill_date)}</td>
                      <td className="px-4 py-3 text-slate-900">{b.doctor_name}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCurrency(b.consultation_fee)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCurrency(b.medicine_fee)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCurrency(b.test_fee)}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {formatCurrency(b.total_amount)}
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={b.payment_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl bg-white border border-slate-200 rounded-xl p-6">
      <div className="pb-4 border-b border-slate-200">
        <p className="text-xs font-mono font-semibold text-[#0F766E]">Patient ID: {data?.patient.patient_code}</p>
        <h2 className="text-lg font-bold text-slate-900 font-display mt-0.5">Edit My Profile</h2>
      </div>
      <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-sm font-semibold text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              value={profileForm.name}
              onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
              className={inputClass}
            />
            <FormError message={profileErrors.name || ''} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Mobile Number *</label>
            <input
              type="tel"
              value={profileForm.mobile}
              onChange={(e) => setProfileForm({ ...profileForm, mobile: e.target.value })}
              className={inputClass}
            />
            <FormError message={profileErrors.mobile || ''} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Age</label>
            <input
              type="number"
              min={0}
              max={130}
              value={profileForm.age}
              onChange={(e) => setProfileForm({ ...profileForm, age: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Gender</label>
            <select
              value={profileForm.gender}
              onChange={(e) => setProfileForm({ ...profileForm, gender: e.target.value as 'Male' | 'Female' | 'Other' })}
              className={inputClass}
            >
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Blood Group</label>
            <select
              value={profileForm.blood_group}
              onChange={(e) => setProfileForm({ ...profileForm, blood_group: e.target.value })}
              className={inputClass}
            >
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>{bg}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-semibold text-slate-700 mb-1">Address</label>
            <input
              type="text"
              value={profileForm.address}
              onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-semibold text-slate-700 mb-1">Current Health Problem</label>
            <textarea
              rows={2}
              value={profileForm.problem}
              onChange={(e) => setProfileForm({ ...profileForm, problem: e.target.value })}
              className={textareaClass}
            />
          </div>
        </div>
        <button type="submit" disabled={savingProfile} className={btnGreen}>
          <Save className="w-4 h-4" />
          {savingProfile ? 'Saving...' : 'Save Profile'}
        </button>
      </form>
    </div>
  );
}

export function PatientDashboard() {
  return (
    <Routes>
      <Route
        index
        element={
          <DashboardLayout title="Patient Portal" subtitle="Your personal health dashboard" navItems={PATIENT_NAV}>
            <PatientContent section="overview" />
          </DashboardLayout>
        }
      />
      <Route
        path="book"
        element={
          <DashboardLayout title="Book Appointment" subtitle="Choose department, doctor, date, and available slot" navItems={PATIENT_NAV}>
            <AppointmentsModule defaultOpenForm />
          </DashboardLayout>
        }
      />
      <Route
        path="visits"
        element={
          <DashboardLayout title="My Appointments & Tokens" subtitle="Track your scheduled visits and live OPD queue" navItems={PATIENT_NAV}>
            <PatientContent section="visits" />
          </DashboardLayout>
        }
      />
      <Route
        path="prescriptions"
        element={
          <DashboardLayout title="Prescriptions & Reports" subtitle="Doctor diagnoses, medicines, and next visit dates" navItems={PATIENT_NAV}>
            <PatientContent section="prescriptions" />
          </DashboardLayout>
        }
      />
      <Route
        path="bills"
        element={
          <DashboardLayout title="My Bills" subtitle="View your paid and pending hospital invoices" navItems={PATIENT_NAV}>
            <PatientContent section="bills" />
          </DashboardLayout>
        }
      />
      <Route
        path="profile"
        element={
          <DashboardLayout title="My Profile" subtitle="Keep your contact and medical details up to date" navItems={PATIENT_NAV}>
            <PatientContent section="profile" />
          </DashboardLayout>
        }
      />
    </Routes>
  );
}
