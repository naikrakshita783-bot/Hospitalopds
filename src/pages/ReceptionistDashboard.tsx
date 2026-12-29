import { useEffect, useState } from 'react';
import { Route, Routes, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Ticket,
  CalendarDays,
  Users,
  Receipt,
  FileBarChart,
} from 'lucide-react';
import { DashboardLayout, type SidebarItem } from '../components/layout/DashboardLayout';
import { KpiCard } from '../components/ui/Common';
import { OpdTokensModule } from '../components/modules/OpdTokensModule';
import { AppointmentsModule } from '../components/modules/AppointmentsModule';
import { PatientsModule } from '../components/modules/PatientsModule';
import { BillingModule } from '../components/modules/BillingModule';
import { ReportsModule } from '../components/modules/ReportsModule';
import type { Appointment, Bill, OpdToken, Patient } from '../types/hms';
import { formatCurrency, getTodayISO } from '../types/hms';
import { apiRequest } from '../utils/api';

const RECEPTION_NAV: SidebarItem[] = [
  { to: '/receptionist', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" />, end: true },
  { to: '/receptionist/tokens', label: 'OPD Tokens', icon: <Ticket className="w-4 h-4" /> },
  { to: '/receptionist/appointments', label: 'Appointments', icon: <CalendarDays className="w-4 h-4" /> },
  { to: '/receptionist/patients', label: 'Patients', icon: <Users className="w-4 h-4" /> },
  { to: '/receptionist/billing', label: 'Billing', icon: <Receipt className="w-4 h-4" /> },
  { to: '/receptionist/reports', label: 'Reports', icon: <FileBarChart className="w-4 h-4" /> },
];

function ReceptionOverview() {
  const [counts, setCounts] = useState({
    patients: 0,
    todayAppts: 0,
    waitingTokens: 0,
    servingToken: 'None',
    unpaidTotal: 0,
  });

  useEffect(() => {
    const today = getTodayISO();
    void Promise.all([
      apiRequest<{ patients: Patient[] }>('/api/patients'),
      apiRequest<{ appointments: Appointment[] }>(`/api/appointments?date=${today}`),
      apiRequest<{ tokens: OpdToken[] }>(`/api/tokens?date=${today}`),
      apiRequest<{ bills: Bill[] }>('/api/bills'),
    ]).then(([p, a, t, b]) => {
      const serving = t.tokens.find((x) => x.status === 'Serving');
      const unpaid = b.bills
        .filter((x) => x.payment_status === 'Unpaid')
        .reduce((acc, x) => acc + Number(x.total_amount), 0);
      setCounts({
        patients: p.patients.length,
        todayAppts: a.appointments.filter((x) => x.status !== 'Cancelled').length,
        waitingTokens: t.tokens.filter((x) => x.status === 'Waiting').length,
        servingToken: serving ? `${serving.token_number} (${serving.patient_name})` : 'None',
        unpaidTotal: unpaid,
      });
    });
  }, []);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Registered Patients" value={counts.patients} accent="blue" icon={<Users className="w-5 h-5" />} />
        <KpiCard label="Today's Appointments" value={counts.todayAppts} accent="green" icon={<CalendarDays className="w-5 h-5" />} />
        <KpiCard label="Waiting OPD Tokens" value={counts.waitingTokens} subtext={`Serving: ${counts.servingToken}`} accent="amber" icon={<Ticket className="w-5 h-5" />} />
        <KpiCard label="Unpaid Bills" value={formatCurrency(counts.unpaidTotal)} accent="red" icon={<Receipt className="w-5 h-5" />} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link to="/receptionist/tokens" className="bg-white border border-slate-200 rounded-xl p-6 hover:border-[#0B4F8C] transition-colors">
          <Ticket className="w-6 h-6 text-[#0B4F8C]" />
          <h2 className="mt-3 text-base font-bold text-slate-900 font-display">OPD Token Desk</h2>
          <p className="mt-1 text-sm text-slate-600">Generate T-1/T-2 tokens, call Next Token, and print token slips.</p>
        </Link>
        <Link to="/receptionist/appointments" className="bg-white border border-slate-200 rounded-xl p-6 hover:border-[#0F766E] transition-colors">
          <CalendarDays className="w-6 h-6 text-[#0F766E]" />
          <h2 className="mt-3 text-base font-bold text-slate-900 font-display">Book Appointment</h2>
          <p className="mt-1 text-sm text-slate-600">Schedule patients by department and doctor without double booking.</p>
        </Link>
        <Link to="/receptionist/billing" className="bg-white border border-slate-200 rounded-xl p-6 hover:border-[#0B4F8C] transition-colors">
          <Receipt className="w-6 h-6 text-[#0B4F8C]" />
          <h2 className="mt-3 text-base font-bold text-slate-900 font-display">Billing Counter</h2>
          <p className="mt-1 text-sm text-slate-600">Auto-calculated consultation fees, medicine/test charges, and print bills.</p>
        </Link>
      </div>
    </div>
  );
}

export function ReceptionistDashboard() {
  return (
    <Routes>
      <Route
        index
        element={
          <DashboardLayout title="Receptionist Desk" subtitle="Front-desk OPD queue, booking, patients, and billing" navItems={RECEPTION_NAV}>
            <ReceptionOverview />
          </DashboardLayout>
        }
      />
      <Route
        path="tokens"
        element={
          <DashboardLayout title="OPD Token System" subtitle="Generate tokens, call next patient, and print slips" navItems={RECEPTION_NAV}>
            <OpdTokensModule />
          </DashboardLayout>
        }
      />
      <Route
        path="appointments"
        element={
          <DashboardLayout title="Appointments" subtitle="Book and manage patient appointments" navItems={RECEPTION_NAV}>
            <AppointmentsModule />
          </DashboardLayout>
        }
      />
      <Route
        path="patients"
        element={
          <DashboardLayout title="Patient Registration" subtitle="Register and update patient records" navItems={RECEPTION_NAV}>
            <PatientsModule mode="manage" />
          </DashboardLayout>
        }
      />
      <Route
        path="billing"
        element={
          <DashboardLayout title="Billing & Payments" subtitle="Create bills and print invoices" navItems={RECEPTION_NAV}>
            <BillingModule />
          </DashboardLayout>
        }
      />
      <Route
        path="reports"
        element={
          <DashboardLayout title="Patient Reports" subtitle="Search patient history by name, mobile, or ID" navItems={RECEPTION_NAV}>
            <ReportsModule />
          </DashboardLayout>
        }
      />
    </Routes>
  );
}
