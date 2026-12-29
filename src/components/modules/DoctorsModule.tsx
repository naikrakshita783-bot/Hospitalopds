import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import type { Department, Doctor } from '../../types/hms';
import { formatCurrency } from '../../types/hms';
import { apiRequest } from '../../utils/api';
import { useToast } from '../../context/ToastContext';
import {
  btnPrimary,
  btnSecondary,
  ConfirmModal,
  DoctorAvatar,
  EmptyState,
  FormError,
  inputClass,
  Modal,
  SearchInput,
  StatusBadge,
} from '../ui/Common';

export function DoctorsModule() {
  const { showSuccess, showError } = useToast();
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Doctor | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Doctor | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    mobile: '',
    department_id: '',
    qualification: 'MBBS, MD',
    experience_years: '5',
    room_number: '',
    fees: '500',
    timing: '09:00 AM – 03:00 PM',
    status: 'Available' as 'Available' | 'On Leave',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, deptRes] = await Promise.all([
        apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
        apiRequest<{ departments: Department[] }>('/api/departments'),
      ]);
      setDoctors(dRes.doctors);
      setDepartments(deptRes.departments);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load doctors.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = doctors.filter((d) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      d.name.toLowerCase().includes(q) ||
      d.department_name.toLowerCase().includes(q) ||
      (d.email || '').toLowerCase().includes(q) ||
      d.room_number.toLowerCase().includes(q)
    );
  });

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      email: '',
      password: '',
      mobile: '',
      department_id: String(departments[0]?.id ?? ''),
      qualification: 'MBBS, MD',
      experience_years: '5',
      room_number: '',
      fees: String(departments[0]?.default_fee ?? 500),
      timing: '09:00 AM – 03:00 PM',
      status: 'Available',
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (d: Doctor) => {
    setEditing(d);
    setForm({
      name: d.name,
      email: d.email || '',
      password: '',
      mobile: d.mobile || '',
      department_id: String(d.department_id),
      qualification: d.qualification,
      experience_years: String(d.experience_years),
      room_number: d.room_number,
      fees: String(d.fees),
      timing: d.timing,
      status: d.status,
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Doctor name is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Valid email is required.';
    if (!editing && form.password.length < 6) errs.password = 'Password must be at least 6 characters.';
    if (editing && form.password && form.password.length < 6) errs.password = 'New password must be at least 6 characters.';
    if (!form.department_id) errs.department_id = 'Select a department.';
    if (!form.room_number.trim()) errs.room_number = 'Room number is required.';
    if (!form.timing.trim()) errs.timing = 'Timing is required.';
    const feeNum = Number(form.fees);
    if (!Number.isFinite(feeNum) || feeNum < 0) errs.fees = 'Enter a valid consultation fee.';

    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      const payload = {
        ...form,
        department_id: Number(form.department_id),
        fees: feeNum,
        experience_years: Number(form.experience_years || 0),
      };
      if (editing) {
        const res = await apiRequest<{ message: string }>(`/api/doctors/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showSuccess(res.message);
      } else {
        const res = await apiRequest<{ message: string }>('/api/doctors', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showSuccess(res.message);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save doctor.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/doctors/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      showSuccess(res.message);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete doctor.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search doctor by name, department, room, or email..."
          className="w-full sm:w-96"
        />
        <button type="button" onClick={openAdd} className={btnPrimary}>
          <Plus className="w-4 h-4" />
          Add Doctor
        </button>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading doctors...
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No doctors found" description="Add a doctor account to get started." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Timing</th>
                  <th className="px-4 py-3 text-right">Fees</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <DoctorAvatar name={d.name} avatarKey={d.avatar_key} size="sm" />
                        <div>
                          <p className="font-semibold text-slate-900">{d.name}</p>
                          <p className="text-xs text-slate-500">{d.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-medium">{d.department_name}</td>
                    <td className="px-4 py-3 font-mono text-slate-700 tabular-nums">{d.room_number}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{d.timing}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(d.fees)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={d.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(d)}
                          className="p-1.5 text-slate-600 hover:text-[#0B4F8C] hover:bg-slate-100 rounded-lg cursor-pointer"
                          aria-label={`Edit ${d.name}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(d)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          aria-label={`Delete ${d.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? `Edit ${editing.name}` : 'Add Doctor Account'}>
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Doctor Name *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
                placeholder="Dr. Full Name"
              />
              <FormError message={errors.name || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Login Email *</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputClass}
                placeholder="doctor@citycare.com"
              />
              <FormError message={errors.email || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                {editing ? 'New Password (optional)' : 'Password *'}
              </label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className={inputClass}
                placeholder={editing ? 'Leave blank to keep' : 'Min 6 characters'}
              />
              <FormError message={errors.password || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Department *</label>
              <select
                value={form.department_id}
                onChange={(e) => {
                  const deptId = e.target.value;
                  const dept = departments.find((x) => String(x.id) === deptId);
                  setForm({
                    ...form,
                    department_id: deptId,
                    fees: editing ? form.fees : String(dept?.default_fee ?? form.fees),
                  });
                }}
                className={inputClass}
              >
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
              <FormError message={errors.department_id || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Room Number *</label>
              <input
                type="text"
                value={form.room_number}
                onChange={(e) => setForm({ ...form, room_number: e.target.value })}
                className={inputClass}
                placeholder="e.g. 204"
              />
              <FormError message={errors.room_number || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Consultation Fee (₹) *</label>
              <input
                type="number"
                value={form.fees}
                onChange={(e) => setForm({ ...form, fees: e.target.value })}
                className={inputClass}
                min={0}
              />
              <FormError message={errors.fees || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Timing *</label>
              <input
                type="text"
                value={form.timing}
                onChange={(e) => setForm({ ...form, timing: e.target.value })}
                className={inputClass}
                placeholder="09:00 AM – 03:00 PM"
              />
              <FormError message={errors.timing || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'Available' | 'On Leave' })}
                className={inputClass}
              >
                <option value="Available">Available</option>
                <option value="On Leave">On Leave</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Mobile</label>
              <input
                type="tel"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className={inputClass}
                placeholder="10-digit number"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Qualification</label>
              <input
                type="text"
                value={form.qualification}
                onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Experience (years)</label>
              <input
                type="number"
                value={form.experience_years}
                onChange={(e) => setForm({ ...form, experience_years: e.target.value })}
                className={inputClass}
                min={0}
              />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Doctor'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Doctor Account"
        message={`Are you sure you want to delete ${deleteTarget?.name}? Their login access will also be removed.`}
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
