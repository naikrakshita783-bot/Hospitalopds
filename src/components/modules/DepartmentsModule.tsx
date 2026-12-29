import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import type { Department } from '../../types/hms';
import { formatCurrency } from '../../types/hms';
import { apiRequest } from '../../utils/api';
import { useToast } from '../../context/ToastContext';
import {
  btnPrimary,
  btnSecondary,
  ConfirmModal,
  FormError,
  inputClass,
  Modal,
  SearchInput,
  textareaClass,
} from '../ui/Common';

export function DepartmentsModule() {
  const { showSuccess, showError } = useToast();
  const [items, setItems] = useState<Department[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Department | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({ name: '', floor: 'Ground Floor', default_fee: '500', description: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ departments: Department[] }>('/api/departments');
      setItems(res.departments);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load departments.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = items.filter((d) => {
    const q = search.trim().toLowerCase();
    return !q || d.name.toLowerCase().includes(q) || d.floor.toLowerCase().includes(q);
  });

  const openAdd = () => {
    setEditing(null);
    setForm({ name: '', floor: 'Ground Floor', default_fee: '500', description: '' });
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (d: Department) => {
    setEditing(d);
    setForm({
      name: d.name,
      floor: d.floor,
      default_fee: String(d.default_fee),
      description: d.description,
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Department name is required.';
    const feeNum = Number(form.default_fee);
    if (!Number.isFinite(feeNum) || feeNum < 0) errs.default_fee = 'Fee must be 0 or higher.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      if (editing) {
        const res = await apiRequest<{ message: string }>(`/api/departments/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ ...form, default_fee: feeNum }),
        });
        showSuccess(res.message);
      } else {
        const res = await apiRequest<{ message: string }>('/api/departments', {
          method: 'POST',
          body: JSON.stringify({ ...form, default_fee: feeNum }),
        });
        showSuccess(res.message);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save department.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/departments/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      showSuccess(res.message);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete department.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search departments..." className="w-full sm:w-80" />
        <button type="button" onClick={openAdd} className={btnPrimary}>
          <Plus className="w-4 h-4" />
          Add Department
        </button>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading departments...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((d) => (
            <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 font-display">{d.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {d.floor} · {d.doctor_count ?? 0} doctors
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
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
                </div>
                <p className="mt-3 text-sm text-slate-600">{d.description || 'Clinical department.'}</p>
              </div>
              <p className="mt-4 pt-3 border-t border-slate-100 text-sm font-semibold text-[#0F766E] tabular-nums">
                Default Fee: {formatCurrency(d.default_fee)}
              </p>
            </div>
          ))}
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? `Edit ${editing.name}` : 'Add Department'}>
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Department Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
            />
            <FormError message={errors.name || ''} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Floor</label>
              <input
                type="text"
                value={form.floor}
                onChange={(e) => setForm({ ...form, floor: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Default Consultation Fee (₹)</label>
              <input
                type="number"
                value={form.default_fee}
                onChange={(e) => setForm({ ...form, default_fee: e.target.value })}
                className={inputClass}
                min={0}
              />
              <FormError message={errors.default_fee || ''} />
            </div>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={textareaClass}
            />
          </div>
          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Saving...' : 'Save Department'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Department"
        message={`Are you sure you want to delete ${deleteTarget?.name}? Departments with assigned doctors cannot be deleted.`}
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
