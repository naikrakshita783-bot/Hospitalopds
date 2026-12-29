import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import type { Receptionist } from '../../types/hms';
import { apiRequest } from '../../utils/api';
import { useToast } from '../../context/ToastContext';
import {
  btnPrimary,
  btnSecondary,
  ConfirmModal,
  EmptyState,
  FormError,
  inputClass,
  Modal,
  SearchInput,
  StatusBadge,
} from '../ui/Common';

export function ReceptionistsModule() {
  const { showSuccess, showError } = useToast();
  const [items, setItems] = useState<Receptionist[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Receptionist | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Receptionist | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    mobile: '',
    shift: 'Morning (8 AM - 4 PM)',
    status: 'Active' as 'Active' | 'Inactive',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ receptionists: Receptionist[] }>('/api/receptionists');
      setItems(res.receptionists);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load receptionists.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = items.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      r.mobile.toLowerCase().includes(q)
    );
  });

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      email: '',
      password: '',
      mobile: '',
      shift: 'Morning (8 AM - 4 PM)',
      status: 'Active',
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (r: Receptionist) => {
    setEditing(r);
    setForm({
      name: r.name,
      email: r.email,
      password: '',
      mobile: r.mobile,
      shift: r.shift,
      status: r.status,
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Name is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Valid email is required.';
    const digits = form.mobile.replace(/\D/g, '');
    if (digits.length < 10) errs.mobile = 'Mobile number must be at least 10 digits.';
    if (!editing && form.password.length < 6) errs.password = 'Password must be at least 6 characters.';
    if (editing && form.password && form.password.length < 6) errs.password = 'New password must be at least 6 characters.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      if (editing) {
        const res = await apiRequest<{ message: string }>(`/api/receptionists/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ ...form, mobile: digits }),
        });
        showSuccess(res.message);
      } else {
        const res = await apiRequest<{ message: string }>('/api/receptionists', {
          method: 'POST',
          body: JSON.stringify({ ...form, mobile: digits }),
        });
        showSuccess(res.message);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save receptionist.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/receptionists/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      showSuccess(res.message);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete receptionist.');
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
          placeholder="Search receptionist by name, email, or mobile..."
          className="w-full sm:w-96"
        />
        <button type="button" onClick={openAdd} className={btnPrimary}>
          <Plus className="w-4 h-4" />
          Add Receptionist
        </button>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading receptionists...
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No receptionists found" description="Create a receptionist account to manage front desk tasks." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Mobile</th>
                  <th className="px-4 py-3">Shift</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.name}</td>
                    <td className="px-4 py-3 text-slate-600">{r.email}</td>
                    <td className="px-4 py-3 font-mono text-slate-700 tabular-nums">{r.mobile}</td>
                    <td className="px-4 py-3 text-slate-600">{r.shift}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="p-1.5 text-slate-600 hover:text-[#0B4F8C] hover:bg-slate-100 rounded-lg cursor-pointer"
                          aria-label={`Edit ${r.name}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(r)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          aria-label={`Delete ${r.name}`}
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

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? `Edit ${editing.name}` : 'Add Receptionist Account'}>
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
              placeholder="Receptionist name"
            />
            <FormError message={errors.name || ''} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Login Email *</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputClass}
                placeholder="desk@citycare.com"
              />
              <FormError message={errors.email || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Mobile *</label>
              <input
                type="tel"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className={inputClass}
                placeholder="10-digit mobile"
              />
              <FormError message={errors.mobile || ''} />
            </div>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Shift</label>
              <select
                value={form.shift}
                onChange={(e) => setForm({ ...form, shift: e.target.value })}
                className={inputClass}
              >
                <option>Morning (8 AM - 4 PM)</option>
                <option>Evening (2 PM - 10 PM)</option>
                <option>Night (10 PM - 6 AM)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'Active' | 'Inactive' })}
                className={inputClass}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Receptionist Account"
        message={`Are you sure you want to delete ${deleteTarget?.name}? They will no longer be able to log in.`}
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
