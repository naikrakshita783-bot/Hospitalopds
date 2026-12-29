import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, AlertTriangle } from 'lucide-react';
import type { Medicine } from '../../types/hms';
import { formatCurrency } from '../../types/hms';
import { apiRequest } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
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

export function PharmacyModule() {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const isAdmin = user?.role === 'admin';

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Medicine | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Medicine | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    category: 'Tablet',
    stock: '50',
    low_stock_threshold: '20',
    unit_price: '25',
    manufacturer: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ medicines: Medicine[] }>('/api/medicines');
      setMedicines(res.medicines);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load medicines.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const lowStockCount = medicines.filter((m) => m.stock <= m.low_stock_threshold).length;

  const filtered = medicines.filter((m) => {
    const matchesLow = !onlyLowStock || m.stock <= m.low_stock_threshold;
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.category.toLowerCase().includes(q) ||
      m.manufacturer.toLowerCase().includes(q);
    return matchesLow && matchesQ;
  });

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      category: 'Tablet',
      stock: '50',
      low_stock_threshold: '20',
      unit_price: '25',
      manufacturer: '',
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (m: Medicine) => {
    setEditing(m);
    setForm({
      name: m.name,
      category: m.category,
      stock: String(m.stock),
      low_stock_threshold: String(m.low_stock_threshold),
      unit_price: String(m.unit_price),
      manufacturer: m.manufacturer,
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Medicine name is required.';
    if (Number(form.stock) < 0 || !Number.isFinite(Number(form.stock))) errs.stock = 'Invalid stock quantity.';
    if (Number(form.unit_price) < 0 || !Number.isFinite(Number(form.unit_price))) errs.unit_price = 'Invalid price.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      const payload = {
        ...form,
        stock: Number(form.stock),
        low_stock_threshold: Number(form.low_stock_threshold || 20),
        unit_price: Number(form.unit_price),
      };
      if (editing) {
        const res = await apiRequest<{ message: string }>(`/api/medicines/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showSuccess(res.message);
      } else {
        const res = await apiRequest<{ message: string }>('/api/medicines', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showSuccess(res.message);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save medicine.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/medicines/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      showSuccess(res.message);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete medicine.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {lowStockCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-900">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            <p className="text-sm font-semibold">
              Low Stock Warning: {lowStockCount} medicine{lowStockCount > 1 ? 's are' : ' is'} running low and need restocking.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOnlyLowStock((prev) => !prev)}
            className="text-xs font-semibold px-3 py-1.5 bg-white border border-red-300 rounded-lg hover:bg-red-100 cursor-pointer whitespace-nowrap"
          >
            {onlyLowStock ? 'Show All Medicines' : 'View Low Stock'}
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search medicine by name, category, or manufacturer..."
          className="w-full sm:w-96"
        />
        {isAdmin && (
          <button type="button" onClick={openAdd} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            Add Medicine
          </button>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading pharmacy inventory...
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No medicines found" description="Try clearing the search filter." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Medicine Name</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Manufacturer</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => {
                  const isLow = m.stock <= m.low_stock_threshold;
                  return (
                    <tr key={m.id} className={isLow ? 'bg-red-50/35' : 'hover:bg-slate-50/70'}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{m.name}</td>
                      <td className="px-4 py-3 text-slate-600">{m.category}</td>
                      <td className="px-4 py-3 text-slate-600">{m.manufacturer || '—'}</td>
                      <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${isLow ? 'text-red-700' : 'text-slate-900'}`}>
                        {m.stock}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatCurrency(m.unit_price)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={isLow ? 'Low Stock' : 'In Stock'} />
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              className="p-1.5 text-slate-600 hover:text-[#0B4F8C] hover:bg-slate-100 rounded-lg cursor-pointer"
                              aria-label={`Edit ${m.name}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(m)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                              aria-label={`Delete ${m.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? `Edit ${editing.name}` : 'Add Medicine'}>
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Medicine Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
              placeholder="e.g. Paracetamol 500mg"
            />
            <FormError message={errors.name || ''} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={inputClass}
              >
                <option>Tablet</option>
                <option>Capsule</option>
                <option>Syrup</option>
                <option>Drops</option>
                <option>Ointment</option>
                <option>Injection</option>
                <option>Powder</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Manufacturer</label>
              <input
                type="text"
                value={form.manufacturer}
                onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Stock Quantity *</label>
              <input
                type="number"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className={inputClass}
                min={0}
              />
              <FormError message={errors.stock || ''} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Low Stock Alert Level</label>
              <input
                type="number"
                value={form.low_stock_threshold}
                onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })}
                className={inputClass}
                min={0}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Unit Price (₹) *</label>
              <input
                type="number"
                step="0.01"
                value={form.unit_price}
                onChange={(e) => setForm({ ...form, unit_price: e.target.value })}
                className={inputClass}
                min={0}
              />
              <FormError message={errors.unit_price || ''} />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Saving...' : 'Save Medicine'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Medicine"
        message={`Are you sure you want to remove ${deleteTarget?.name} from pharmacy inventory?`}
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
