import React, { useCallback, useEffect, useState } from 'react';
import { Ticket, ArrowRightCircle, Printer, CheckCircle2 } from 'lucide-react';
import type { Doctor, OpdToken, Patient } from '../../types/hms';
import { formatDateShort, getTodayISO } from '../../types/hms';
import { apiRequest } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  btnGreen,
  btnPrimary,
  btnSecondary,
  EmptyState,
  inputClass,
  Modal,
  SearchInput,
  StatusBadge,
} from '../ui/Common';

export function OpdTokensModule() {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const canManage = user?.role === 'receptionist' || user?.role === 'admin';

  const [tokens, setTokens] = useState<OpdToken[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [loading, setLoading] = useState(true);

  const [genOpen, setGenOpen] = useState(false);
  const [genPatientId, setGenPatientId] = useState('');
  const [genDoctorId, setGenDoctorId] = useState('');
  const [generating, setGenerating] = useState(false);

  const [printToken, setPrintToken] = useState<OpdToken | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const promises: Promise<unknown>[] = [
        apiRequest<{ tokens: OpdToken[] }>(`/api/tokens?date=${encodeURIComponent(date)}`),
      ];
      if (canManage) {
        promises.push(apiRequest<{ patients: Patient[] }>('/api/patients'));
        promises.push(apiRequest<{ doctors: Doctor[] }>('/api/doctors'));
      }
      const [tRes, pRes, dRes] = (await Promise.all(promises)) as [
        { tokens: OpdToken[] },
        { patients: Patient[] } | undefined,
        { doctors: Doctor[] } | undefined
      ];
      setTokens(tRes.tokens);
      if (pRes) {
        setPatients(pRes.patients);
        if (!genPatientId && pRes.patients[0]) setGenPatientId(String(pRes.patients[0].id));
      }
      if (dRes) {
        setDoctors(dRes.doctors);
        const firstDoc = dRes.doctors.find((d) => d.status === 'Available') || dRes.doctors[0];
        if (!genDoctorId && firstDoc) setGenDoctorId(String(firstDoc.id));
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load OPD tokens.');
    } finally {
      setLoading(false);
    }
  }, [date, canManage, showError, genPatientId, genDoctorId]);

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, canManage]);

  const nowServing = tokens.filter((t) => t.status === 'Serving');
  const waitingCount = tokens.filter((t) => t.status === 'Waiting').length;
  const doneCount = tokens.filter((t) => t.status === 'Done').length;

  const filtered = tokens.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.token_number.toLowerCase().includes(q) ||
      (t.patient_name || '').toLowerCase().includes(q) ||
      (t.patient_mobile || '').toLowerCase().includes(q) ||
      (t.doctor_name || '').toLowerCase().includes(q)
    );
  });

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genPatientId || !genDoctorId) {
      showError('Please select both patient and doctor.');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiRequest<{ token: OpdToken; message: string }>('/api/tokens', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: Number(genPatientId),
          doctor_id: Number(genDoctorId),
          token_date: date,
        }),
      });
      showSuccess(res.message);
      setGenOpen(false);
      setPrintToken(res.token);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to generate token.');
    } finally {
      setGenerating(false);
    }
  };

  const handleNextToken = async () => {
    try {
      const res = await apiRequest<{ token: OpdToken | null; message: string }>('/api/tokens/next', {
        method: 'POST',
        body: JSON.stringify({ token_date: date }),
      });
      showSuccess(res.message);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to call next token.');
    }
  };

  const handleStatusChange = async (id: number, status: 'Waiting' | 'Serving' | 'Done') => {
    try {
      const res = await apiRequest<{ message: string }>(`/api/tokens/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showSuccess(res.message);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update token.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Now Serving Banner */}
      <div className="bg-[#0B4F8C] text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <p className="text-sm font-semibold text-sky-200">Now Serving</p>
          {nowServing.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-baseline gap-x-6 gap-y-2">
              <span className="text-5xl sm:text-6xl font-extrabold font-mono tracking-tight tabular-nums">
                {nowServing[0].token_number}
              </span>
              <div>
                <p className="text-xl font-bold font-display">{nowServing[0].patient_name}</p>
                <p className="text-sm text-sky-100">
                  {nowServing[0].doctor_name} · Room {nowServing[0].room_number} · {nowServing[0].department_name}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-2xl sm:text-3xl font-bold font-display text-white/95">
              No token currently serving
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-6 text-sm text-sky-100 tabular-nums">
            <span>Waiting: <strong className="text-white">{waitingCount}</strong></span>
            <span>Serving: <strong className="text-white">{nowServing.length}</strong></span>
            <span>Done: <strong className="text-white">{doneCount}</strong></span>
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleNextToken}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-bold text-[#0B4F8C] bg-white rounded-xl hover:bg-sky-50 transition-colors cursor-pointer"
            >
              <ArrowRightCircle className="w-5 h-5" />
              Call Next Token
            </button>
            <button
              type="button"
              onClick={() => setGenOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-bold text-white bg-[#0F766E] border border-teal-500/50 rounded-xl hover:bg-[#0D5F59] transition-colors cursor-pointer"
            >
              <Ticket className="w-5 h-5" />
              Generate Token
            </button>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search by token (T-1), patient name, or mobile..."
          className="w-full sm:w-96"
        />
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-slate-600">Date:</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
          />
        </div>
      </div>

      {/* Queue Table */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading OPD queue...
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No tokens in queue"
          description={canManage ? 'Click Generate Token to issue the next OPD token.' : 'No tokens issued for this date.'}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Token</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Mobile</th>
                  <th className="px-4 py-3">Doctor &amp; Room</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((t) => (
                  <tr key={t.id} className={t.status === 'Serving' ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'}>
                    <td className="px-4 py-3 font-mono text-base font-extrabold text-[#0B4F8C] tabular-nums whitespace-nowrap">
                      {t.token_number}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{t.patient_name}</p>
                      <p className="text-xs font-mono text-slate-500">{t.patient_code}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {t.patient_mobile || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{t.doctor_name}</p>
                      <p className="text-xs text-slate-500">Room {t.room_number} · {t.department_name}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canManage && t.status === 'Waiting' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(t.id, 'Serving')}
                            className="px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer"
                          >
                            Serve
                          </button>
                        )}
                        {canManage && t.status !== 'Done' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(t.id, 'Done')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Done
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPrintToken(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0B4F8C] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Slip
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

      {/* Generate Token Modal */}
      <Modal open={genOpen} onClose={() => setGenOpen(false)} title="Generate OPD Token">
        <form onSubmit={handleGenerate} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Select Patient *</label>
            <select
              value={genPatientId}
              onChange={(e) => setGenPatientId(e.target.value)}
              className={inputClass}
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.patient_code}) · {p.mobile}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Select Doctor *</label>
            <select
              value={genDoctorId}
              onChange={(e) => setGenDoctorId(e.target.value)}
              className={inputClass}
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} · {d.department_name} (Room {d.room_number})
                </option>
              ))}
            </select>
          </div>
          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
            <button type="button" onClick={() => setGenOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={generating} className={btnGreen}>
              {generating ? 'Generating...' : 'Issue Token'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Token Slip Modal */}
      <Modal
        open={Boolean(printToken)}
        onClose={() => setPrintToken(null)}
        title="OPD Token Slip"
        maxWidth="max-w-md"
      >
        {printToken && (
          <div>
            <div className="printable-area border-2 border-dashed border-slate-300 rounded-xl p-6 text-center bg-white">
              <p className="text-lg font-extrabold text-[#0B4F8C] font-display">City Care Hospital</p>
              <p className="text-xs text-slate-500 mt-0.5">Outpatient Department Token Slip</p>

              <div className="my-5 py-4 bg-sky-50 border border-sky-200 rounded-xl">
                <p className="text-xs font-semibold text-slate-600">Token Number</p>
                <p className="text-5xl font-extrabold font-mono text-[#0B4F8C] tabular-nums mt-1">
                  {printToken.token_number}
                </p>
              </div>

              <div className="space-y-2 text-sm text-left border-t border-slate-200 pt-4">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Patient Name</span>
                  <span className="font-semibold text-slate-900 text-right">{printToken.patient_name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Patient ID</span>
                  <span className="font-mono font-semibold text-slate-900">{printToken.patient_code}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Doctor</span>
                  <span className="font-semibold text-slate-900 text-right">{printToken.doctor_name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Room Number</span>
                  <span className="font-mono font-semibold text-slate-900">Room {printToken.room_number}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Date</span>
                  <span className="font-semibold text-slate-900">{formatDateShort(printToken.token_date)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Issued Time</span>
                  <span className="font-mono text-slate-900">
                    {new Date(printToken.created_at).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>

              <p className="mt-5 text-xs text-slate-500">
                Please wait near the consultation room until your token is announced.
              </p>
            </div>

            <div className="mt-4 flex justify-end gap-3 no-print">
              <button type="button" onClick={() => setPrintToken(null)} className={btnSecondary}>
                Close
              </button>
              <button type="button" onClick={() => window.print()} className={btnPrimary}>
                <Printer className="w-4 h-4" />
                Print Token Slip
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
