import React, { useEffect, useState } from 'react';
import { Search, Printer, FileText } from 'lucide-react';
import type { Patient, PatientHistory } from '../../types/hms';
import { formatCurrency, formatDateShort } from '../../types/hms';
import { apiRequest } from '../../utils/api';
import { useToast } from '../../context/ToastContext';
import { btnPrimary, btnSecondary, EmptyState, inputClass, StatusBadge } from '../ui/Common';

export function ReportsModule() {
  const { showError } = useToast();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Patient[]>([]);
  const [selectedHistory, setSelectedHistory] = useState<PatientHistory | null>(null);
  const [loading, setLoading] = useState(false);

  const runSearch = async (q: string) => {
    setLoading(true);
    try {
      const res = await apiRequest<{ patients: Patient[] }>(
        `/api/reports/search?q=${encodeURIComponent(q.trim())}`
      );
      setResults(res.patients);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runSearch('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query);
  };

  const viewReport = async (patientId: number) => {
    try {
      const history = await apiRequest<PatientHistory>(`/api/patients/${patientId}/history`);
      setSelectedHistory(history);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load patient report.');
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-lg">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search patient by name, mobile number, or Patient ID (CC-1001)..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <button type="submit" className={btnPrimary} disabled={loading}>
          {loading ? 'Searching...' : 'Search Patient'}
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 space-y-2.5">
          {results.length === 0 ? (
            <EmptyState title="No matching patients" description="Try another name, mobile, or ID." />
          ) : (
            results.map((p) => {
              const active = selectedHistory?.patient.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => viewReport(p.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-50 border-[#0B4F8C]'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 text-sm">{p.name}</span>
                    <span className="text-xs font-mono font-semibold text-[#0B4F8C]">{p.patient_code}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                    {p.mobile} · {p.age} yrs · {p.gender} · {p.blood_group}
                  </p>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-8">
          {!selectedHistory ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-12 text-center">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="mt-3 text-base font-bold text-slate-900 font-display">Select a patient</p>
              <p className="mt-1 text-sm text-slate-500">
                Choose a patient from the list to view their complete appointments, tokens, prescriptions, and bills.
              </p>
            </div>
          ) : (
            <div className="printable-area bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#0F766E]">Full Patient Report · City Care Hospital</p>
                  <h2 className="text-2xl font-bold text-slate-900 font-display mt-1">
                    {selectedHistory.patient.name}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1 font-mono tabular-nums">
                    {selectedHistory.patient.patient_code} · {selectedHistory.patient.age} yrs · {selectedHistory.patient.gender} · Blood: {selectedHistory.patient.blood_group} · {selectedHistory.patient.mobile}
                  </p>
                  {selectedHistory.patient.problem && (
                    <p className="text-sm text-slate-700 mt-2">
                      <strong>Problem:</strong> {selectedHistory.patient.problem}
                    </p>
                  )}
                </div>
                <button type="button" onClick={() => window.print()} className={`${btnSecondary} no-print`}>
                  <Printer className="w-4 h-4" />
                  Print Report
                </button>
              </div>

              {/* Appointments */}
              <section>
                <h3 className="text-sm font-bold text-slate-900 mb-2">
                  Appointments ({selectedHistory.appointments.length})
                </h3>
                {selectedHistory.appointments.length === 0 ? (
                  <p className="text-sm text-slate-500">No appointments found.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {selectedHistory.appointments.map((a) => (
                      <div key={a.id} className="px-4 py-2.5 flex justify-between items-center text-sm">
                        <div>
                          <p className="font-semibold text-slate-900">{a.doctor_name} · {a.department_name}</p>
                          <p className="text-xs text-slate-500">{formatDateShort(a.appointment_date)} at {a.time_slot}</p>
                        </div>
                        <StatusBadge status={a.status} />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Tokens */}
              <section>
                <h3 className="text-sm font-bold text-slate-900 mb-2">
                  OPD Tokens ({selectedHistory.tokens.length})
                </h3>
                {selectedHistory.tokens.length === 0 ? (
                  <p className="text-sm text-slate-500">No OPD tokens found.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {selectedHistory.tokens.map((t) => (
                      <div key={t.id} className="px-4 py-2.5 flex justify-between items-center text-sm">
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
              </section>

              {/* Prescriptions */}
              <section>
                <h3 className="text-sm font-bold text-slate-900 mb-2">
                  Prescriptions ({selectedHistory.prescriptions.length})
                </h3>
                {selectedHistory.prescriptions.length === 0 ? (
                  <p className="text-sm text-slate-500">No prescriptions recorded.</p>
                ) : (
                  <div className="space-y-3">
                    {selectedHistory.prescriptions.map((rx) => (
                      <div key={rx.id} className="border border-slate-200 rounded-lg p-4 text-sm">
                        <div className="flex justify-between gap-2">
                          <p className="font-bold text-slate-900">{rx.diagnosis}</p>
                          <span className="text-xs text-slate-500">{formatDateShort(rx.created_at)}</span>
                        </div>
                        <p className="text-xs text-[#0B4F8C]">{rx.doctor_name} · {rx.department_name}</p>
                        <ul className="mt-2 space-y-1 list-disc list-inside text-slate-700">
                          {rx.medicines.map((m, i) => (
                            <li key={i}>
                              <strong>{m.name}</strong> — {m.dosage} ({m.duration})
                            </li>
                          ))}
                        </ul>
                        {rx.next_visit_date && (
                          <p className="mt-2 text-xs font-semibold text-[#0F766E]">
                            Next Visit: {formatDateShort(rx.next_visit_date)}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Bills */}
              <section>
                <h3 className="text-sm font-bold text-slate-900 mb-2">
                  Bills ({selectedHistory.bills.length})
                </h3>
                {selectedHistory.bills.length === 0 ? (
                  <p className="text-sm text-slate-500">No billing records found.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {selectedHistory.bills.map((b) => (
                      <div key={b.id} className="px-4 py-2.5 flex justify-between items-center text-sm">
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
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
