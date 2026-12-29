import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Printer, Trash2, CheckCircle2 } from 'lucide-react';
import type { Bill, Doctor, Patient } from '../../types/hms';
import { formatCurrency, formatDateShort } from '../../types/hms';
import { apiRequest } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  btnGreen,
  btnPrimary,
  btnSecondary,
  ConfirmModal,
  EmptyState,
  inputClass,
  Modal,
  SearchInput,
  StatusBadge,
} from '../ui/Common';

export function BillingModule() {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const isAdmin = user?.role === 'admin';

  const [bills, setBills] = useState<Bill[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Paid' | 'Unpaid'>('all');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    patient_id: '',
    doctor_id: '',
    medicine_fee: '0',
    test_fee: '0',
    payment_status: 'Unpaid' as 'Paid' | 'Unpaid',
    payment_method: 'Cash',
    notes: '',
  });

  const [printBill, setPrintBill] = useState<Bill | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Bill | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, pRes, dRes] = await Promise.all([
        apiRequest<{ bills: Bill[] }>('/api/bills'),
        apiRequest<{ patients: Patient[] }>('/api/patients'),
        apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
      ]);
      setBills(bRes.bills);
      setPatients(pRes.patients);
      setDoctors(dRes.doctors);
      if (!form.patient_id && pRes.patients[0]) {
        setForm((prev) => ({ ...prev, patient_id: String(pRes.patients[0].id) }));
      }
      if (!form.doctor_id && dRes.doctors[0]) {
        setForm((prev) => ({ ...prev, doctor_id: String(dRes.doctors[0].id) }));
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load billing records.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedDoctor = doctors.find((d) => String(d.id) === form.doctor_id);
  const consultationFee = Number(selectedDoctor?.fees ?? 0);
  const medicineFee = Number(form.medicine_fee || 0);
  const testFee = Number(form.test_fee || 0);
  const liveTotal = consultationFee + medicineFee + testFee;

  const filtered = bills.filter((b) => {
    if (statusFilter !== 'all' && b.payment_status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.bill_number.toLowerCase().includes(q) ||
      (b.patient_name || '').toLowerCase().includes(q) ||
      (b.patient_code || '').toLowerCase().includes(q) ||
      (b.doctor_name || '').toLowerCase().includes(q)
    );
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.patient_id || !form.doctor_id) {
      showError('Please select both patient and doctor.');
      return;
    }
    if (medicineFee < 0 || testFee < 0) {
      showError('Fees cannot be negative.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ bill: Bill; message: string }>('/api/bills', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: Number(form.patient_id),
          doctor_id: Number(form.doctor_id),
          medicine_fee: medicineFee,
          test_fee: testFee,
          payment_status: form.payment_status,
          payment_method: form.payment_status === 'Paid' ? form.payment_method : 'Pending',
          notes: form.notes.trim(),
        }),
      });
      showSuccess(res.message);
      setFormOpen(false);
      setForm((prev) => ({ ...prev, medicine_fee: '0', test_fee: '0', notes: '', payment_status: 'Unpaid' }));
      setPrintBill(res.bill);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to create bill.');
    } finally {
      setSaving(false);
    }
  };

  const togglePaid = async (b: Bill) => {
    const nextStatus = b.payment_status === 'Paid' ? 'Unpaid' : 'Paid';
    try {
      const res = await apiRequest<{ message: string }>(`/api/bills/${b.id}/pay`, {
        method: 'PATCH',
        body: JSON.stringify({
          payment_status: nextStatus,
          payment_method: nextStatus === 'Paid' ? 'Cash' : 'Pending',
        }),
      });
      showSuccess(res.message);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update payment status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await apiRequest<{ message: string }>(`/api/bills/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      showSuccess(res.message);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete bill.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search bill #, patient, ID, or doctor..."
            className="w-full sm:w-80"
          />
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg w-fit">
            {(['all', 'Paid', 'Unpaid'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? 'All' : st}
              </button>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => setFormOpen(true)} className={btnPrimary}>
          <Plus className="w-4 h-4" />
          Create Bill
        </button>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading bills...
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No bills found" description="Create a new patient bill to get started." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Bill #</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3 text-right">Consult</th>
                  <th className="px-4 py-3 text-right">Medicine</th>
                  <th className="px-4 py-3 text-right">Test</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#0B4F8C] whitespace-nowrap">
                      {b.bill_number}
                      <p className="text-xs font-sans font-normal text-slate-500">{formatDateShort(b.bill_date)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{b.patient_name}</p>
                      <p className="text-xs font-mono text-slate-500">{b.patient_code}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{b.doctor_name}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCurrency(b.consultation_fee)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCurrency(b.medicine_fee)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCurrency(b.test_fee)}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                      {formatCurrency(b.total_amount)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.payment_status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {b.payment_status === 'Unpaid' && (
                          <button
                            type="button"
                            onClick={() => togglePaid(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Mark Paid
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPrintBill(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0B4F8C] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(b)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                            aria-label={`Delete ${b.bill_number}`}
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

      {/* Create Bill Modal */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Create Patient Bill">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Patient *</label>
              <select
                value={form.patient_id}
                onChange={(e) => setForm({ ...form, patient_id: e.target.value })}
                className={inputClass}
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.patient_code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Doctor *</label>
              <select
                value={form.doctor_id}
                onChange={(e) => setForm({ ...form, doctor_id: e.target.value })}
                className={inputClass}
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({formatCurrency(d.fees)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Consultation Fee (auto)
              </label>
              <input
                type="text"
                readOnly
                value={formatCurrency(consultationFee)}
                className={`${inputClass} bg-slate-100 font-mono font-bold text-slate-800`}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Medicine Fee (₹)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.medicine_fee}
                onChange={(e) => setForm({ ...form, medicine_fee: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Test / Lab Fee (₹)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.test_fee}
                onChange={(e) => setForm({ ...form, test_fee: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Payment Status</label>
              <select
                value={form.payment_status}
                onChange={(e) => setForm({ ...form, payment_status: e.target.value as 'Paid' | 'Unpaid' })}
                className={inputClass}
              >
                <option value="Unpaid">Unpaid</option>
                <option value="Paid">Paid</option>
              </select>
            </div>
            {form.payment_status === 'Paid' && (
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Payment Method</label>
                <select
                  value={form.payment_method}
                  onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                  className={inputClass}
                >
                  <option>Cash</option>
                  <option>UPI</option>
                  <option>Card</option>
                  <option>Insurance</option>
                </select>
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className={inputClass}
                placeholder="e.g. ECG, Blood test, prescribed medicines"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-700">Total Amount</span>
            <span className="text-2xl font-extrabold font-mono text-[#0B4F8C] tabular-nums">
              {formatCurrency(liveTotal)}
            </span>
          </div>

          <div className="pt-2 flex justify-end gap-3">
            <button type="button" onClick={() => setFormOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnGreen}>
              {saving ? 'Creating...' : 'Save & View Bill'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Bill Modal */}
      <Modal
        open={Boolean(printBill)}
        onClose={() => setPrintBill(null)}
        title={`Invoice · ${printBill?.bill_number || ''}`}
        maxWidth="max-w-lg"
      >
        {printBill && (
          <div>
            <div className="printable-area bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xl font-extrabold text-[#0B4F8C] font-display">City Care Hospital</p>
                  <p className="text-xs text-slate-500">42 MG Road, Health District, Bengaluru</p>
                </div>
                <div className="text-right">
                  <p className="font-mono font-bold text-slate-900">{printBill.bill_number}</p>
                  <p className="text-xs text-slate-500">{formatDateShort(printBill.bill_date)}</p>
                  <div className="mt-1">
                    <StatusBadge status={printBill.payment_status} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Patient</p>
                  <p className="font-bold text-slate-900">{printBill.patient_name}</p>
                  <p className="text-xs font-mono text-slate-600">{printBill.patient_code}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Consulting Doctor</p>
                  <p className="font-bold text-slate-900">{printBill.doctor_name}</p>
                  <p className="text-xs text-slate-600">{printBill.department_name}</p>
                </div>
              </div>

              <table className="w-full text-sm border-t border-b border-slate-200">
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2.5 text-slate-700">Consultation Fee</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{formatCurrency(printBill.consultation_fee)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-slate-700">Medicine Charges</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{formatCurrency(printBill.medicine_fee)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-slate-700">Diagnostic / Lab Tests</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{formatCurrency(printBill.test_fee)}</td>
                  </tr>
                </tbody>
              </table>

              <div className="flex items-center justify-between text-base font-extrabold text-slate-900">
                <span>Total Amount</span>
                <span className="font-mono text-xl text-[#0B4F8C] tabular-nums">
                  {formatCurrency(printBill.total_amount)}
                </span>
              </div>

              {printBill.notes && <p className="text-xs text-slate-600">Notes: {printBill.notes}</p>}
              <p className="text-xs text-slate-500 text-center pt-2 border-t border-slate-100">
                Thank you for choosing City Care Hospital. Wishing you a speedy recovery.
              </p>
            </div>

            <div className="mt-4 flex justify-end gap-3 no-print">
              <button type="button" onClick={() => setPrintBill(null)} className={btnSecondary}>
                Close
              </button>
              <button type="button" onClick={() => window.print()} className={btnPrimary}>
                <Printer className="w-4 h-4" />
                Print Bill
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Bill"
        message={`Are you sure you want to delete invoice ${deleteTarget?.bill_number}?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
