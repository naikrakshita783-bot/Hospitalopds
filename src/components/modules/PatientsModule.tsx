import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, History, Printer } from 'lucide-react';
import type { Patient, PatientHistory } from '../../types/hms';
import { BLOOD_GROUPS, formatCurrency, formatDateShort } from '../../types/hms';
import { apiRequest } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  btnDanger,
  btnPrimary,
  btnSecondary,
  ConfirmModal,
  EmptyState,
  FormError,
  inputClass,
  Modal,
  SearchInput,
  StatusBadge,
  textareaClass,
} from '../ui/Common';

export function PatientsModule({ mode = 'manage' }: { mode?: 'manage' | 'doctor' }) {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const canDelete = user?.role === 'admin';
  const canAddEdit = user?.role === 'admin' || user?.role === 'receptionist';

  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    age: '',
    gender: 'Male' as 'Male' | 'Female' | 'Other',
    mobile: '',
    address: '',
    blood_group: 'O+',
    problem: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [deleteTarget, setDeleteTarget] = useState<Patient | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [historyData, setHistoryData] = useState<PatientHistory | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    try {
      const endpoint = mode === 'doctor' ? '/api/doctor/patients' : '/api/patients';
      const data = await apiRequest<{ patients: Patient[] }>(endpoint);
      setPatients(data.patients);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load patients.');
    } finally {
      setLoading(false);
    }
  }, [mode, showError]);

  useEffect(() => {
    void loadPatients();
  }, [loadPatients]);

  const filtered = patients.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.patient_code.toLowerCase().includes(q) ||
      p.mobile.toLowerCase().includes(q) ||
      p.problem.toLowerCase().includes(q)
    );
  });

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      email: '',
      age: '',
      gender: 'Male',
      mobile: '',
      address: '',
      blood_group: 'O+',
      problem: '',
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (p: Patient) => {
    setEditing(p);
    setForm({
      name: p.name,
      email: p.email || '',
      age: String(p.age ?? 0),
      gender: p.gender,
      mobile: p.mobile,
      address: p.address || '',
      blood_group: p.blood_group || 'Unknown',
      problem: p.problem || '',
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Patient name is required.';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errs.email = 'Please enter a valid email address.';
    }
    const digits = form.mobile.replace(/\D/g, '');
    if (digits.length < 10) errs.mobile = 'Mobile number must be at least 10 digits.';
    const ageNum = Number(form.age || 0);
    if (!Number.isFinite(ageNum) || ageNum < 0 || ageNum > 130) {
      errs.age = 'Please enter a valid age.';
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      if (editing) {
        const res = await apiRequest<{ message: string }>(`/api/patients/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ ...form, age: ageNum, mobile: digits }),
        });
        showSuccess(res.message);
      } else {
        const res = await apiRequest<{ message: string }>('/api/patients', {
          method: 'POST',
          body: JSON.stringify({ ...form, age: ageNum, mobile: digits }),
        });
        showSuccess(res.message);
      }
      setFormOpen(false);
      await loadPatients();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save patient.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/patients/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      showSuccess(res.message);
      setDeleteTarget(null);
      await loadPatients();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete patient.');
    } finally {
      setDeleting(false);
    }
  };

  const openHistory = async (p: Patient) => {
    try {
      const res = await apiRequest<PatientHistory>(`/api/patients/${p.id}/history`);
      setHistoryData(res);
      setHistoryOpen(true);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to load history.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search by name, Patient ID, mobile, or problem..."
          className="w-full sm:w-96"
        />
        {canAddEdit && (
          <button type="button" onClick={openAdd} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            Add Patient
          </button>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading patients...
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No patients found"
          description={search ? 'Try a different search term.' : 'Register a patient to get started.'}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Patient ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Age / Gender</th>
                  <th className="px-4 py-3">Mobile</th>
                  <th className="px-4 py-3">Blood</th>
                  <th className="px-4 py-3">Problem</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#0B4F8C] tabular-nums whitespace-nowrap">
                      {p.patient_code}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{p.name}</p>
                      {p.address && <p className="text-xs text-slate-500 truncate max-w-[200px]">{p.address}</p>}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap tabular-nums">
                      {p.age || '—'} · {p.gender}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {p.mobile}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                      {p.blood_group}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[220px] truncate">
                      {p.problem || '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openHistory(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0B4F8C] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          History
                        </button>
                        {canAddEdit && (
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="p-1.5 text-slate-600 hover:text-[#0B4F8C] hover:bg-slate-100 rounded-lg cursor-pointer"
                            aria-label={`Edit ${p.name}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                            aria-label={`Delete ${p.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Patient · ${editing.patient_code}` : 'Register New Patient'}
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
                placeholder="Patient full name"
              />
              <FormError message={errors.name || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Mobile Number *</label>
              <input
                type="tel"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className={inputClass}
                placeholder="10-digit mobile"
              />
              <FormError message={errors.mobile || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Email (optional)</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputClass}
                placeholder="patient@example.com"
              />
              <FormError message={errors.email || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Age</label>
              <input
                type="number"
                value={form.age}
                onChange={(e) => setForm({ ...form, age: e.target.value })}
                className={inputClass}
                min={0}
                max={130}
                placeholder="Age in years"
              />
              <FormError message={errors.age || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Gender</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as 'Male' | 'Female' | 'Other' })}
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
                value={form.blood_group}
                onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                className={inputClass}
              >
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={inputClass}
                placeholder="Street, area, city"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Health Problem / Symptoms</label>
              <textarea
                rows={2}
                value={form.problem}
                onChange={(e) => setForm({ ...form, problem: e.target.value })}
                className={textareaClass}
                placeholder="Brief reason for visit"
              />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Register Patient'}
            </button>
          </div>
        </form>
      </Modal>

      {/* History Modal */}
      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={`Medical History · ${historyData?.patient.name || ''}`}
        maxWidth="max-w-3xl"
      >
        {historyData && (
          <div className="printable-area space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-lg font-bold text-slate-900 font-display">{historyData.patient.name}</p>
                <p className="text-sm text-slate-600 mt-0.5 font-mono tabular-nums">
                  {historyData.patient.patient_code} · {historyData.patient.age} yrs · {historyData.patient.gender} · Blood: {historyData.patient.blood_group} · {historyData.patient.mobile}
                </p>
                {historyData.patient.problem && (
                  <p className="text-sm text-slate-700 mt-2">
                    <span className="font-semibold">Chief Problem:</span> {historyData.patient.problem}
                  </p>
                )}
              </div>
              <button type="button" onClick={() => window.print()} className={`${btnSecondary} no-print`}>
                <Printer className="w-4 h-4" />
                Print
              </button>
            </div>

            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2">Appointments ({historyData.appointments.length})</h4>
              {historyData.appointments.length === 0 ? (
                <p className="text-sm text-slate-500">No appointments recorded.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {historyData.appointments.map((a) => (
                    <div key={a.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div>
                        <p className="font-semibold text-slate-900">{a.doctor_name} · {a.department_name}</p>
                        <p className="text-xs text-slate-500">
                          {formatDateShort(a.appointment_date)} at {a.time_slot}
                          {a.reason ? ` — ${a.reason}` : ''}
                        </p>
                      </div>
                      <StatusBadge status={a.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2">OPD Tokens ({historyData.tokens.length})</h4>
              {historyData.tokens.length === 0 ? (
                <p className="text-sm text-slate-500">No OPD tokens recorded.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {historyData.tokens.map((t) => (
                    <div key={t.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div>
                        <p className="font-semibold text-slate-900">
                          <span className="font-mono text-[#0B4F8C] mr-2">{t.token_number}</span>
                          {t.doctor_name} (Room {t.room_number})
                        </p>
                        <p className="text-xs text-slate-500">{formatDateShort(t.token_date)}</p>
                      </div>
                      <StatusBadge status={t.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2">Prescriptions ({historyData.prescriptions.length})</h4>
              {historyData.prescriptions.length === 0 ? (
                <p className="text-sm text-slate-500">No prescriptions recorded.</p>
              ) : (
                <div className="space-y-3">
                  {historyData.prescriptions.map((rx) => (
                    <div key={rx.id} className="border border-slate-200 rounded-lg p-4 text-sm">
                      <div className="flex justify-between gap-2">
                        <p className="font-bold text-slate-900">{rx.diagnosis}</p>
                        <span className="text-xs text-slate-500">{formatDateShort(rx.created_at)}</span>
                      </div>
                      <p className="text-xs text-[#0B4F8C] mt-0.5">{rx.doctor_name} · {rx.department_name}</p>
                      <ul className="mt-2 space-y-1 text-slate-700 list-disc list-inside">
                        {rx.medicines.map((m, i) => (
                          <li key={i}>
                            <span className="font-medium">{m.name}</span> — {m.dosage} ({m.duration})
                          </li>
                        ))}
                      </ul>
                      {rx.notes && <p className="mt-2 text-xs text-slate-600">Notes: {rx.notes}</p>}
                      {rx.next_visit_date && (
                        <p className="mt-1 text-xs font-semibold text-[#0F766E]">
                          Next visit: {formatDateShort(rx.next_visit_date)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {user?.role !== 'doctor' && (
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-2">Bills ({historyData.bills.length})</h4>
                {historyData.bills.length === 0 ? (
                  <p className="text-sm text-slate-500">No bills recorded.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {historyData.bills.map((b) => (
                      <div key={b.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm">
                        <div>
                          <p className="font-semibold text-slate-900">
                            <span className="font-mono mr-2">{b.bill_number}</span>
                            {formatCurrency(b.total_amount)}
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatDateShort(b.bill_date)} · {b.doctor_name}
                          </p>
                        </div>
                        <StatusBadge status={b.payment_status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Patient Record"
        message={`Are you sure you want to permanently delete ${deleteTarget?.name} (${deleteTarget?.patient_code}) and all linked records?`}
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {canDelete && deleteTarget && <span className="sr-only">{btnDanger}</span>}
    </div>
  );
}
