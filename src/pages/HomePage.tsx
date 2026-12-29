import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PhoneCall, Clock, MapPin, ArrowRight, Stethoscope, ShieldCheck, CalendarCheck } from 'lucide-react';
import type { Department, Doctor, HospitalSettings } from '../types/hms';
import { formatCurrency, roleHomePath, ROLE_LABELS } from '../types/hms';
import { apiRequest } from '../utils/api';
import { HERO_HOSPITAL_IMAGE } from '../utils/assets';
import { useAuth } from '../context/AuthContext';
import { DoctorAvatar, StatusBadge } from '../components/ui/Common';

interface PublicData {
  hospital: HospitalSettings;
  departments: Department[];
  doctors: Doctor[];
  stats: { available_doctors: number; total_departments: number };
}

export function HomePage() {
  const { user } = useAuth();
  const [data, setData] = useState<PublicData | null>(null);
  const [selectedDept, setSelectedDept] = useState<number | 'all'>('all');

  useEffect(() => {
    void apiRequest<PublicData>('/api/public/hospital')
      .then((res) => setData(res))
      .catch(() => setData(null));
  }, []);

  const filteredDoctors =
    data?.doctors.filter((d) => selectedDept === 'all' || d.department_id === selectedDept) ?? [];

  const emergency = data?.hospital?.emergency_number || '108 / +91 1800-108-2470';
  const hospitalName = data?.hospital?.hospital_name || 'City Care Hospital';

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Bar — clean 3-zone contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="text-lg font-extrabold tracking-tight text-[#0B4F8C] font-display whitespace-nowrap shrink-0"
          >
            {hospitalName}
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#departments" className="hover:text-[#0B4F8C] transition-colors whitespace-nowrap shrink-0">
              Departments
            </a>
            <a href="#doctors" className="hover:text-[#0B4F8C] transition-colors whitespace-nowrap shrink-0">
              Doctors
            </a>
            <a href="#contact" className="hover:text-[#0B4F8C] transition-colors whitespace-nowrap shrink-0">
              Emergency
            </a>
            <Link
              to={user ? roleHomePath(user.role) : '/signup'}
              className="hover:text-[#0B4F8C] transition-colors whitespace-nowrap shrink-0"
            >
              {user ? `${ROLE_LABELS[user.role]} Dashboard` : 'Patient Signup'}
            </Link>
          </nav>

          <div className="flex items-center shrink-0">
            <Link
              to={user ? roleHomePath(user.role) : '/login'}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0B4F8C] rounded-lg hover:bg-[#093E70] transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Portal' : 'Login'}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-semibold text-[#0F766E]">
              24/7 Emergency &amp; Multi-Specialty Outpatient Care
            </p>
            <h1 className="mt-3 text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 font-display leading-[1.1] [text-wrap:balance]">
              Trusted medical care, live OPD queue, and instant records.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Book appointments with specialist doctors across 7 departments, track your OPD token
              in real time, and access prescriptions and bills securely from one portal.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to={user?.role === 'patient' ? '/patient/book' : user ? roleHomePath(user.role) : '/login?redirect=book'}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0F766E] rounded-lg hover:bg-[#0D5F59] transition-colors whitespace-nowrap"
              >
                <CalendarCheck className="w-4 h-4" />
                Book Appointment
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#0B4F8C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Portal Login
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="mt-9 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
              <div className="flex items-center gap-2.5">
                <PhoneCall className="w-4 h-4 text-red-600 shrink-0" />
                <span className="text-slate-500">Emergency:</span>
                <span className="font-bold text-slate-900 font-mono tabular-nums">{emergency}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <Clock className="w-4 h-4 text-[#0B4F8C] shrink-0" />
                <span>{data?.hospital?.opd_hours || 'Mon–Sat: 8:00 AM – 8:00 PM'}</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
              <img
                src={HERO_HOSPITAL_IMAGE}
                alt="City Care Hospital main atrium and entrance"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-900/75 via-slate-900/30 to-transparent p-6 text-white">
                <p className="text-sm font-semibold">
                  {data?.hospital?.address || '42 MG Road, Health District, Bengaluru 560001'}
                </p>
                <p className="text-xs text-white/85 mt-1">
                  {data?.stats?.total_departments ?? 7} Departments ·{' '}
                  {data?.stats?.available_doctors ?? 6} Doctors Available Today · Pharmacy &amp; Diagnostics
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 3-column summary row */}
        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-b border-slate-200 py-8">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-lg bg-sky-50 text-[#0B4F8C] flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display">01. Specialist Departments</h2>
              <p className="mt-1 text-sm text-slate-600">
                General Medicine, Cardiology, Ortho, Skin, Dental, Eye, and Child care under one roof.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-[#0F766E] flex items-center justify-center shrink-0">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display">02. Live OPD Token Queue</h2>
              <p className="mt-1 text-sm text-slate-600">
                Slot-protected booking prevents double-booking, paired with real-time token tracking.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-lg bg-sky-50 text-[#0B4F8C] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display">03. Role-Protected Records</h2>
              <p className="mt-1 text-sm text-slate-600">
                Separate secure dashboards for Patients, Doctors, Receptionists, and Hospital Admins.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Departments */}
      <section id="departments" className="bg-[#F8FAFC] border-t border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#0B4F8C]">Clinical Departments</p>
              <h2 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 font-display">
                Specialized care across 7 units
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedDept('all');
                document.getElementById('doctors')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="text-sm font-semibold text-[#0B4F8C] hover:underline whitespace-nowrap cursor-pointer"
            >
              View all doctors
            </button>
          </div>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {(data?.departments ?? []).map((dept, idx) => (
              <button
                key={dept.id}
                type="button"
                onClick={() => {
                  setSelectedDept(dept.id);
                  document.getElementById('doctors')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#0B4F8C] transition-colors cursor-pointer"
              >
                <p className="text-xs font-mono text-slate-500">
                  {String(idx + 1).padStart(2, '0')} · {dept.floor}
                </p>
                <h3 className="mt-2 text-lg font-bold text-slate-900 font-display">{dept.name}</h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{dept.description}</p>
                <p className="mt-4 pt-3 border-t border-slate-100 text-xs font-semibold text-[#0F766E] tabular-nums">
                  Consultation from {formatCurrency(dept.default_fee)}
                </p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Doctors */}
      <section id="doctors" className="bg-white border-t border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#0F766E]">Medical Team</p>
              <h2 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 font-display">
                Available doctors
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSelectedDept('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  selectedDept === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
              {(data?.departments ?? []).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDept(d.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    selectedDept === d.id
                      ? 'bg-white text-[#0B4F8C] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {d.name}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredDoctors.map((doc) => (
              <div
                key={doc.id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <DoctorAvatar name={doc.name} avatarKey={doc.avatar_key} size="lg" />
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 font-display truncate">
                          {doc.name}
                        </h3>
                        <p className="text-sm font-medium text-[#0B4F8C]">{doc.department_name}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">{doc.qualification}</p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 space-y-2 text-sm text-slate-600">
                    <div className="flex justify-between">
                      <span>Room &amp; Experience</span>
                      <span className="font-medium text-slate-900 tabular-nums">
                        Room {doc.room_number} · {doc.experience_years} yrs
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>OPD Timing</span>
                      <span className="font-medium text-slate-900">{doc.timing}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Consultation Fee</span>
                      <span className="font-bold text-slate-900 font-mono tabular-nums">
                        {formatCurrency(doc.fees)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <StatusBadge status={doc.status} />
                  <Link
                    to={user?.role === 'patient' ? '/patient/book' : '/login?redirect=book'}
                    className={`text-sm font-semibold transition-colors ${
                      doc.status === 'Available'
                        ? 'text-[#0B4F8C] hover:underline'
                        : 'text-slate-400 pointer-events-none'
                    }`}
                  >
                    {doc.status === 'Available' ? 'Book Appointment' : 'Currently Unavailable'}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Emergency Contact & Footer */}
      <footer id="contact" className="bg-[#0B4F8C] text-white">
        <div className="max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div>
            <p className="text-xl font-extrabold font-display">{hospitalName}</p>
            <p className="mt-2 text-sm text-sky-100 leading-relaxed">
              Modern outpatient and emergency healthcare with real-time digital records and role-based clinical workflows.
            </p>
          </div>
          <div className="space-y-2 text-sm text-sky-100">
            <p className="font-semibold text-white">24/7 Emergency Helpline</p>
            <p className="text-2xl font-bold text-white font-mono tabular-nums">{emergency}</p>
            <p className="flex items-center gap-2 pt-1">
              <MapPin className="w-4 h-4 shrink-0" />
              <span>{data?.hospital?.address || '42 MG Road, Health District, Bengaluru 560001'}</span>
            </p>
          </div>
          <div className="space-y-2 text-sm text-sky-100">
            <p className="font-semibold text-white">Quick Access</p>
            <div className="flex flex-col gap-1.5 pt-1">
              <Link to="/login" className="hover:text-white transition-colors w-fit">
                Login (Patient, Doctor, Receptionist, Admin)
              </Link>
              <Link to="/signup" className="hover:text-white transition-colors w-fit">
                New Patient Registration
              </Link>
              <p className="text-sky-200 pt-1">
                Reception: {data?.hospital?.general_phone || '+91 80 4120 8900'}
              </p>
            </div>
          </div>
        </div>
        <div className="border-t border-white/15">
          <div className="max-w-7xl mx-auto px-6 py-4 text-xs text-sky-100 flex flex-col sm:flex-row justify-between gap-2">
            <span>© {new Date().getFullYear()} {hospitalName}. All rights reserved.</span>
            <span>{data?.hospital?.email || 'care@citycarehospital.org'}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
