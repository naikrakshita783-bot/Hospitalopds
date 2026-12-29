import React, { useCallback, useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import {
  Stethoscope,
  Users,
  FilePlus2,
  CalendarDays,
  CheckCircle2,
  Plus,
  Trash2,
} from 'lucide-react';
import { DashboardLayout, type SidebarItem } from '../components/layout/DashboardLayout';
import {
  btnGreen,
  btnPrimary,
  btnSecondary,
  EmptyState,
  FormError,
  inputClass,
  KpiCard,
  Modal,
  StatusBadge,
  textareaClass,
} from '../components/ui/Common';
import { PatientsModule } from '../components/modules/PatientsModule';
import type { Appointment, Doctor, Medicine, MedicineItem, OpdToken, Prescription } from '../types/hms';
import { formatDateShort } from '../types/hms';
import { apiRequest } from '../utils/api';
import { useToast } from '../context/ToastContext';

const DOCTOR_NAV: SidebarItem[] = [
  { to: '/doctor', label: "Today's Queue", icon: <Stethoscope className="w-4 h-4" />, end: true },
  { to: '/doctor/patients', label: 'My Patients', icon: <Users className="w-4 h-4" /> },
  { to: '/doctor/prescriptions', label: 'Prescriptions', icon: <FilePlus2 className="w-4 h-4" /> },
  { to: '/doctor/appointments', label: 'Appointments', icon: <CalendarDays className="w-4 h-4" /> },
];

interface DoctorQueueData {
  doctor: Doctor;
  tokens: OpdToken[];
  todayAppointments: Appointment[];
  allAppointments: Appointment[];
  prescriptions: Prescription[];
  today: string;
}

function DoctorWorkspace({ view }: { view: 'queue' | 'prescriptions' | 'appointments' }) {
  const { showSuccess, showError } = useToast();
  const [data, setData] = useState<DoctorQueueData | null>(null);
  const [catalogMeds, setCatalogMeds] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);

  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<{
    patient_id: number;
    patient_name: string;
    patient_code: string;
    problem: string;
    token_id: number | null;
    appointment_id: number | null;
  } | null>(null);
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [nextVisitDate, setNextVisitDate] = useState('');
  const [markDone, setMarkDone] = useState(true);
  const [medRows, setMedRows] = useState<MedicineItem[]>([
    { name: '', dosage: '1 tablet twice daily after food', duration: '5 days' },
  ]);
  const [rxError, setRxError] = useState('');
  const [savingRx, setSavingRx] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [qRes, mRes] = await Promise.all([
        apiRequest<DoctorQueueData>('/api/doctor/queue'),
        apiRequest<{ medicines: Medicine[] }>('/api/medicines'),
      ]);
      setData(qRes);
      setCatalogMeds(mRes.medicines);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load doctor queue.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openPrescription = (item: {
    patient_id: number;
    patient_name?: string;
    patient_code?: string;
    problem?: string;
    reason?: string;
    token_id?: number | null;
    appointment_id?: number | null;
  }) => {
    setSelectedPatient({
      patient_id: item.patient_id,
      patient_name: item.patient_name || 'Patient',
      patient_code: item.patient_code || '',
      problem: item.problem || item.reason || '',
      token_id: item.token_id ?? null,
      appointment_id: item.appointment_id ?? null,
    });
    setDiagnosis('');
    setNotes('');
    setNextVisitDate('');
    setMarkDone(true);
    setMedRows([{ name: catalogMeds[0]?.name || '', dosage: '1 tablet twice daily after food', duration: '5 days' }]);
    setRxError('');
    setRxModalOpen(true);
  };

  const handleSaveRx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient) return;
    if (!diagnosis.trim()) {
      setRxError('Please enter a diagnosis.');
      return;
    }
    const cleanMeds = medRows.filter((m) => m.name.trim().length > 0);
    if (cleanMeds.length === 0) {
      setRxError('Please add at least one medicine.');
      return;
    }

    setSavingRx(true);
    setRxError('');
    try {
      const res = await apiRequest<{ message: string }>('/api/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: selectedPatient.patient_id,
          token_id: selectedPatient.token_id,
          appointment_id: selectedPatient.appointment_id,
          diagnosis: diagnosis.trim(),
          medicines: cleanMeds,
          notes: notes.trim(),
          next_visit_date: nextVisitDate || null,
          mark_done: markDone,
        }),
      });
      showSuccess(res.message);
      setRxModalOpen(false);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save prescription.');
    } finally {
      setSavingRx(false);
    }
  };

  const markTokenDone = async (tokenId: number) => {
    try {
      const res = await apiRequest<{ message: string }>(`/api/tokens/${tokenId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'Done' }),
      });
      showSuccess(res.message);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to mark token done.');
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Loading your workspace...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {view === 'queue' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiCard
              label="Today's OPD Tokens"
              value={data?.tokens.length ?? 0}
              subtext={`Room ${data?.doctor?.room_number || '—'} · ${data?.doctor?.department_name || ''}`}
              accent="blue"
            />
            <KpiCard
              label="Waiting / Serving"
              value={(data?.tokens ?? []).filter((t) => t.status !== 'Done').length}
              accent="amber"
            />
            <KpiCard
              label="Completed Today"
              value={(data?.tokens ?? []).filter((t) => t.status === 'Done').length}
              accent="green"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900 font-display">
                Today's Patient Queue ({formatDateShort(data?.today)})
              </h2>
            </div>
            {(data?.tokens ?? []).length === 0 ? (
              <div className="p-8">
                <EmptyState title="No tokens in your queue today" description="Patients assigned to you will appear here." />
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data!.tokens.map((t) => (
                  <div key={t.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono text-lg font-extrabold text-[#0B4F8C]">{t.token_number}</span>
                        <span className="text-base font-bold text-slate-900">{t.patient_name}</span>
                        <span className="text-xs font-mono text-slate-500">{t.patient_code}</span>
                        <StatusBadge status={t.status} />
                      </div>
                      <p className="text-sm text-slate-600">
                        {t.age} yrs · {t.gender} · Blood: {t.blood_group}
                        {t.time_slot ? ` · Slot ${t.time_slot}` : ''}
                      </p>
                      <p className="text-sm text-slate-800">
                        <span className="font-semibold">Problem:</span> {t.problem || t.reason || 'General checkup'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          openPrescription({
                            patient_id: t.patient_id,
                            patient_name: t.patient_name,
                            patient_code: t.patient_code,
                            problem: t.problem,
                            reason: t.reason,
                            token_id: t.id,
                            appointment_id: t.appointment_id,
                          })
                        }
                        className={btnPrimary}
                      >
                        <FilePlus2 className="w-4 h-4" />
                        Write Prescription
                      </button>
                      {t.status !== 'Done' && (
                        <button type="button" onClick={() => markTokenDone(t.id)} className={btnGreen}>
                          <CheckCircle2 className="w-4 h-4" />
                          Mark Done
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900 font-display">Today's Booked Appointments</h2>
            </div>
            {(data?.todayAppointments ?? []).length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No booked appointments for today.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data!.todayAppointments.map((a) => (
                  <div key={a.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-semibold text-slate-900">
                        <span className="font-mono text-[#0B4F8C] mr-2">{a.time_slot}</span>
                        {a.patient_name} ({a.patient_code})
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">{a.reason || a.problem || 'Consultation'}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={a.status} />
                      <button
                        type="button"
                        onClick={() =>
                          openPrescription({
                            patient_id: a.patient_id,
                            patient_name: a.patient_name,
                            patient_code: a.patient_code,
                            problem: a.reason || a.problem,
                            appointment_id: a.id,
                          })
                        }
                        className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                      >
                        Prescribe
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {view === 'prescriptions' && (
        <div className="space-y-4">
          {(data?.prescriptions ?? []).length === 0 ? (
            <EmptyState title="No prescriptions written yet" description="Write a prescription from Today's Queue." />
          ) : (
            data!.prescriptions.map((rx) => (
              <div key={rx.id} className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="text-base font-bold text-slate-900">
                      {rx.patient_name} <span className="text-xs font-mono text-slate-500 ml-1">{rx.patient_code}</span>
                    </p>
                    <p className="text-sm font-semibold text-[#0B4F8C] mt-0.5">{rx.diagnosis}</p>
                  </div>
                  <span className="text-xs text-slate-500">{formatDateShort(rx.created_at)}</span>
                </div>
                <ul className="mt-3 space-y-1 text-sm text-slate-700 list-disc list-inside">
                  {rx.medicines.map((m, i) => (
                    <li key={i}>
                      <strong>{m.name}</strong> — {m.dosage} ({m.duration})
                    </li>
                  ))}
                </ul>
                {rx.notes && <p className="mt-2 text-xs text-slate-600">Notes: {rx.notes}</p>}
                {rx.next_visit_date && (
                  <p className="mt-2 text-xs font-semibold text-[#0F766E]">
                    Next Visit: {formatDateShort(rx.next_visit_date)}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {view === 'appointments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date &amp; Slot</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.allAppointments ?? []).map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">{formatDateShort(a.appointment_date)}</p>
                      <p className="text-xs font-mono text-[#0B4F8C]">{a.time_slot}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{a.patient_name}</p>
                      <p className="text-xs font-mono text-slate-500">{a.patient_code}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{a.reason || a.problem || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          openPrescription({
                            patient_id: a.patient_id,
                            patient_name: a.patient_name,
                            patient_code: a.patient_code,
                            problem: a.reason || a.problem,
                            appointment_id: a.id,
                          })
                        }
                        className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                      >
                        Write Prescription
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Write Prescription Modal */}
      <Modal
        open={rxModalOpen}
        onClose={() => setRxModalOpen(false)}
        title={`Prescription · ${selectedPatient?.patient_name || ''}`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveRx} className="space-y-4">
          {selectedPatient?.problem && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700">
              <strong>Reported Problem:</strong> {selectedPatient.problem}
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Diagnosis *</label>
            <input
              type="text"
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              className={inputClass}
              placeholder="e.g. Acute viral fever, Mild hypertension"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-semibold text-slate-700">Medicines &amp; Dosage *</label>
              <button
                type="button"
                onClick={() =>
                  setMedRows((prev) => [...prev, { name: '', dosage: '1 tablet twice daily', duration: '5 days' }])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Medicine
              </button>
            </div>

            {medRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  list="hospital-medicines-list"
                  value={row.name}
                  onChange={(e) => {
                    const copy = [...medRows];
                    copy[idx] = { ...copy[idx], name: e.target.value };
                    setMedRows(copy);
                  }}
                  placeholder="Medicine name"
                  className={`${inputClass} sm:col-span-5`}
                />
                <input
                  type="text"
                  value={row.dosage}
                  onChange={(e) => {
                    const copy = [...medRows];
                    copy[idx] = { ...copy[idx], dosage: e.target.value };
                    setMedRows(copy);
                  }}
                  placeholder="Dosage"
                  className={`${inputClass} sm:col-span-4`}
                />
                <input
                  type="text"
                  value={row.duration}
                  onChange={(e) => {
                    const copy = [...medRows];
                    copy[idx] = { ...copy[idx], duration: e.target.value };
                    setMedRows(copy);
                  }}
                  placeholder="5 days"
                  className={`${inputClass} sm:col-span-2`}
                />
                {medRows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setMedRows(medRows.filter((_, i) => i !== idx))}
                    className="p-2 text-red-600 hover:bg-red-50 rounded-lg sm:col-span-1 flex justify-center cursor-pointer"
                    aria-label="Remove medicine"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            <datalist id="hospital-medicines-list">
              {catalogMeds.map((m) => (
                <option key={m.id} value={m.name} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Next Visit Date</label>
              <input
                type="date"
                value={nextVisitDate}
                onChange={(e) => setNextVisitDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markDone}
                  onChange={(e) => setMarkDone(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#0F766E]"
                />
                Mark patient visit as Done
              </label>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Clinical Advice / Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={textareaClass}
              placeholder="Rest, fluids, follow-up tests..."
            />
          </div>

          <FormError message={rxError} />

          <div className="pt-3 flex justify-end gap-3 border-t border-slate-200">
            <button type="button" onClick={() => setRxModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={savingRx} className={btnGreen}>
              {savingRx ? 'Saving...' : 'Save Prescription'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function DoctorDashboard() {
  return (
    <Routes>
      <Route
        index
        element={
          <DashboardLayout title="Doctor Panel" subtitle="Your patients and today's OPD queue" navItems={DOCTOR_NAV}>
            <DoctorWorkspace view="queue" />
          </DashboardLayout>
        }
      />
      <Route
        path="patients"
        element={
          <DashboardLayout title="My Patients" subtitle="Only patients assigned to you" navItems={DOCTOR_NAV}>
            <PatientsModule mode="doctor" />
          </DashboardLayout>
        }
      />
      <Route
        path="prescriptions"
        element={
          <DashboardLayout title="Prescriptions Written" subtitle="Diagnosis and medicine records you authored" navItems={DOCTOR_NAV}>
            <DoctorWorkspace view="prescriptions" />
          </DashboardLayout>
        }
      />
      <Route
        path="appointments"
        element={
          <DashboardLayout title="My Appointments" subtitle="Scheduled and completed visits" navItems={DOCTOR_NAV}>
            <DoctorWorkspace view="appointments" />
          </DashboardLayout>
        }
      />
    </Routes>
  );
}
