import { useEffect, useState } from 'react';
import { Route, Routes, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Stethoscope,
  UserCheck,
  Building,
  CalendarDays,
  Ticket,
  Receipt,
  Pill,
  FileBarChart,
  Settings,
  Clock,
  IndianRupee,
  AlertTriangle,
} from 'lucide-react';
import { DashboardLayout, type SidebarItem } from '../components/layout/DashboardLayout';
import { KpiCard, StatusBadge } from '../components/ui/Common';
import { PatientsModule } from '../components/modules/PatientsModule';
import { DoctorsModule } from '../components/modules/DoctorsModule';
import { ReceptionistsModule } from '../components/modules/ReceptionistsModule';
import { DepartmentsModule } from '../components/modules/DepartmentsModule';
import { AppointmentsModule } from '../components/modules/AppointmentsModule';
import { OpdTokensModule } from '../components/modules/OpdTokensModule';
import { BillingModule } from '../components/modules/BillingModule';
import { PharmacyModule } from '../components/modules/PharmacyModule';
import { ReportsModule } from '../components/modules/ReportsModule';
import { SettingsModule } from '../components/modules/SettingsModule';
import type { Appointment, OpdToken } from '../types/hms';
import { formatCurrency, formatDateShort } from '../types/hms';
import { apiRequest } from '../utils/api';
import { useToast } from '../context/ToastContext';

const ADMIN_NAV: SidebarItem[] = [
  { to: '/admin', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" />, end: true },
  { to: '/admin/patients', label: 'Patients', icon: <Users className="w-4 h-4" /> },
  { to: '/admin/doctors', label: 'Doctors', icon: <Stethoscope className="w-4 h-4" /> },
  { to: '/admin/receptionists', label: 'Receptionists', icon: <UserCheck className="w-4 h-4" /> },
  { to: '/admin/departments', label: 'Departments & Fees', icon: <Building className="w-4 h-4" /> },
  { to: '/admin/appointments', label: 'Appointments', icon: <CalendarDays className="w-4 h-4" /> },
  { to: '/admin/tokens', label: 'OPD Tokens', icon: <Ticket className="w-4 h-4" /> },
  { to: '/admin/billing', label: 'Billing', icon: <Receipt className="w-4 h-4" /> },
  { to: '/admin/pharmacy', label: 'Pharmacy', icon: <Pill className="w-4 h-4" /> },
  { to: '/admin/reports', label: 'Reports', icon: <FileBarChart className="w-4 h-4" /> },
  { to: '/admin/settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
];

interface AdminDashboardData {
  stats: {
    total_patients: number;
    total_doctors: number;
    available_doctors: number;
    today_appointments: number;
    waiting_tokens: number;
    serving_tokens: number;
    today_income: number;
    pending_bills_total: number;
    low_stock_medicines: number;
  };
  recentTokens: OpdToken[];
  recentAppointments: Appointment[];
  today: string;
}

function AdminOverview() {
  const { showError } = useToast();
  const [data, setData] = useState<AdminDashboardData | null>(null);

  useEffect(() => {
    void apiRequest<AdminDashboardData>('/api/admin/dashboard')
      .then(setData)
      .catch((err) => showError(err instanceof Error ? err.message : 'Failed to load dashboard.'));
  }, [showError]);

  const s = data?.stats;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <KpiCard
          label="Total Patients"
          value={s?.total_patients ?? '—'}
          subtext="Registered records"
          accent="blue"
          icon={<Users className="w-5 h-5" />}
        />
        <KpiCard
          label="Total Doctors"
          value={s?.total_doctors ?? '—'}
          subtext={`${s?.available_doctors ?? 0} available today`}
          accent="green"
          icon={<Stethoscope className="w-5 h-5" />}
        />
        <KpiCard
          label="Today's Appointments"
          value={s?.today_appointments ?? '—'}
          subtext={data ? formatDateShort(data.today) : ''}
          accent="blue"
          icon={<CalendarDays className="w-5 h-5" />}
        />
        <KpiCard
          label="Waiting Tokens"
          value={s?.waiting_tokens ?? '—'}
          subtext={`${s?.serving_tokens ?? 0} serving now`}
          accent="amber"
          icon={<Clock className="w-5 h-5" />}
        />
        <KpiCard
          label="Today's Income"
          value={s ? formatCurrency(s.today_income) : '—'}
          subtext={`Unpaid: ${formatCurrency(s?.pending_bills_total ?? 0)}`}
          accent="green"
          icon={<IndianRupee className="w-5 h-5" />}
        />
      </div>

      {s && s.low_stock_medicines > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-red-900">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            <span>
              {s.low_stock_medicines} pharmacy medicine{s.low_stock_medicines > 1 ? 's are' : ' is'} running low on stock.
            </span>
          </div>
          <Link to="/admin/pharmacy" className="text-sm font-bold text-red-800 hover:underline whitespace-nowrap">
            Open Pharmacy
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Live OPD Queue Snapshot */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 font-display">Today's OPD Queue</h2>
            <Link to="/admin/tokens" className="text-xs font-semibold text-[#0B4F8C] hover:underline">
              Manage Queue
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.recentTokens ?? []).length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No tokens issued today.</p>
            ) : (
              data!.recentTokens.map((t) => (
                <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">
                      <span className="font-mono text-[#0B4F8C] mr-2">{t.token_number}</span>
                      {t.patient_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t.doctor_name} · Room {t.room_number}
                    </p>
                  </div>
                  <StatusBadge status={t.status} />
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Appointments Snapshot */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 font-display">Recent Appointments</h2>
            <Link to="/admin/appointments" className="text-xs font-semibold text-[#0B4F8C] hover:underline">
              View All
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.recentAppointments ?? []).length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No appointments booked yet.</p>
            ) : (
              data!.recentAppointments.map((a) => (
                <div key={a.id} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{a.patient_name}</p>
                    <p className="text-xs text-slate-500">
                      {a.doctor_name} · {formatDateShort(a.appointment_date)} at {a.time_slot}
                    </p>
                  </div>
                  <StatusBadge status={a.status} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminDashboard() {
  return (
    <Routes>
      <Route
        index
        element={
          <DashboardLayout title="Admin Dashboard" subtitle="City Care Hospital overview & controls" navItems={ADMIN_NAV}>
            <AdminOverview />
          </DashboardLayout>
        }
      />
      <Route
        path="patients"
        element={
          <DashboardLayout title="Patient Management" subtitle="Search, register, edit, delete, and view history" navItems={ADMIN_NAV}>
            <PatientsModule mode="manage" />
          </DashboardLayout>
        }
      />
      <Route
        path="doctors"
        element={
          <DashboardLayout title="Doctor Management" subtitle="Manage doctors, login accounts, rooms, fees, and availability" navItems={ADMIN_NAV}>
            <DoctorsModule />
          </DashboardLayout>
        }
      />
      <Route
        path="receptionists"
        element={
          <DashboardLayout title="Receptionist Management" subtitle="Create, edit, and remove front-desk accounts" navItems={ADMIN_NAV}>
            <ReceptionistsModule />
          </DashboardLayout>
        }
      />
      <Route
        path="departments"
        element={
          <DashboardLayout title="Departments & Consultation Fees" subtitle="Manage clinical departments and default fees" navItems={ADMIN_NAV}>
            <DepartmentsModule />
          </DashboardLayout>
        }
      />
      <Route
        path="appointments"
        element={
          <DashboardLayout title="Appointments" subtitle="Slot-protected scheduling across all departments" navItems={ADMIN_NAV}>
            <AppointmentsModule />
          </DashboardLayout>
        }
      />
      <Route
        path="tokens"
        element={
          <DashboardLayout title="OPD Token System" subtitle="Live queue, Now Serving display, and printable slips" navItems={ADMIN_NAV}>
            <OpdTokensModule />
          </DashboardLayout>
        }
      />
      <Route
        path="billing"
        element={
          <DashboardLayout title="Billing & Invoices" subtitle="Generate bills, record payments, and print invoices" navItems={ADMIN_NAV}>
            <BillingModule />
          </DashboardLayout>
        }
      />
      <Route
        path="pharmacy"
        element={
          <DashboardLayout title="Pharmacy Inventory" subtitle="Medicine stock, pricing, and low-stock alerts" navItems={ADMIN_NAV}>
            <PharmacyModule />
          </DashboardLayout>
        }
      />
      <Route
        path="reports"
        element={
          <DashboardLayout title="Patient Reports" subtitle="Search complete medical & billing history" navItems={ADMIN_NAV}>
            <ReportsModule />
          </DashboardLayout>
        }
      />
      <Route
        path="settings"
        element={
          <DashboardLayout title="Hospital Settings" subtitle="Emergency helpline, address, and OPD hours" navItems={ADMIN_NAV}>
            <SettingsModule />
          </DashboardLayout>
        }
      />
    </Routes>
  );
}
