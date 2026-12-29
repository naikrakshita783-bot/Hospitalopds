import React, { useCallback, useEffect, useState } from 'react';
import { CalendarPlus, CheckCircle2, XCircle } from 'lucide-react';
import type { Appointment, Department, Doctor, Patient } from '../../types/hms';
import { formatCurrency, formatDateShort, getTodayISO, TIME_SLOTS } from '../../types/hms';
import { apiRequest } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  btnGreen,
  btnSecondary,
  ConfirmModal,
  EmptyState,
  FormError,
  inputClass,
  SearchInput,
  StatusBadge,
  textareaClass,
} from '../ui/Common';

export function AppointmentsModule({
  defaultOpenForm = false,
  onBooked,
}: {
  defaultOpenForm?: boolean;
  onBooked?: () => void;
}) {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const isPatient = user?.role === 'patient';
  const canBook = user?.role === 'patient' || user?.role === 'receptionist' || user?.role === 'admin';

  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);

  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(defaultOpenForm);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [patientId, setPatientId] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [timeSlot, setTimeSlot] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const promises: Promise<unknown>[] = [
        apiRequest<{ departments: Department[] }>('/api/departments'),
        apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
        apiRequest<{ appointments: Appointment[] }>('/api/appointments'),
      ];
      if (user?.role === 'admin' || user?.role === 'receptionist') {
        promises.push(apiRequest<{ patients: Patient[] }>('/api/patients'));
      }
      const [deptRes, docRes, apptRes, patRes] = (await Promise.all(promises)) as [
        { departments: Department[] },
        { doctors: Doctor[] },
        { appointments: Appointment[] },
        { patients: Patient[] } | undefined
      ];
      setDepartments(deptRes.departments);
      setDoctors(docRes.doctors);
      setAppointments(apptRes.appointments);
      if (patRes) {
        setPatients(patRes.patients);
        if (!patientId && patRes.patients[0]) setPatientId(String(patRes.patients[0].id));
      }
      if (!departmentId && deptRes.departments[0]) {
        setDepartmentId(String(deptRes.departments[0].id));
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load appointments.');
    } finally {
      setLoading(false);
    }
  }, [user?.role, showError, departmentId, patientId]);

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.role]);

  // Only doctors of selected department
  const deptDoctors = doctors.filter((d) => String(d.department_id) === departmentId);
  const selectedDoctor = doctors.find((d) => String(d.id) === doctorId) || null;

  useEffect(() => {
    const firstAvail = deptDoctors.find((d) => d.status === 'Available') || deptDoctors[0];
    if (firstAvail && !deptDoctors.some((d) => String(d.id) === doctorId)) {
      setDoctorId(String(firstAvail.id));
    } else if (deptDoctors.length === 0) {
      setDoctorId('');
    }
  }, [departmentId, doctors, deptDoctors, doctorId]);

  // Fetch already-booked slots whenever doctor or date changes
  useEffect(() => {
    if (!doctorId || !date) {
      setBookedSlots([]);
      return;
    }
    void apiRequest<{ bookedSlots: string[] }>(
      `/api/appointments/slots?doctor_id=${encodeURIComponent(doctorId)}&date=${encodeURIComponent(date)}`
    )
      .then((res) => {
        setBookedSlots(res.bookedSlots);
        if (res.bookedSlots.includes(timeSlot)) {
          setTimeSlot('');
        }
      })
      .catch(() => setBookedSlots([]));
  }, [doctorId, date, timeSlot]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!isPatient && !patientId) errs.patientId = 'Please select a patient.';
    if (!departmentId) errs.departmentId = 'Please select a department.';
    if (!doctorId) errs.doctorId = 'Please select a doctor.';
    if (selectedDoctor?.status === 'On Leave') errs.doctorId = 'Selected doctor is currently On Leave.';
    if (!date) errs.date = 'Please choose an appointment date.';
    if (!timeSlot) errs.timeSlot = 'Please pick an available time slot.';
    if (bookedSlots.includes(timeSlot)) errs.timeSlot = 'This time slot is already booked.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: isPatient ? user?.patient_id : Number(patientId),
          doctor_id: Number(doctorId),
          appointment_date: date,
          time_slot: timeSlot,
          reason: reason.trim(),
        }),
      });
      showSuccess(res.message);
      setReason('');
      setTimeSlot('');
      if (!defaultOpenForm) setShowForm(false);
      await loadAll();
      // Refresh slots
      const slotRes = await apiRequest<{ bookedSlots: string[] }>(
        `/api/appointments/slots?doctor_id=${encodeURIComponent(doctorId)}&date=${encodeURIComponent(date)}`
      );
      setBookedSlots(slotRes.bookedSlots);
      onBooked?.();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to book appointment.');
    } finally {
      setSubmitting(false);
    }
  };

  const updateStatus = async (id: number, status: 'Completed' | 'Cancelled') => {
    try {
      const res = await apiRequest<{ message: string }>(`/api/appointments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showSuccess(res.message);
      setCancelTarget(null);
      await loadAll();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const filtered = appointments.filter((a) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (a.patient_name || '').toLowerCase().includes(q) ||
      (a.patient_code || '').toLowerCase().includes(q) ||
      (a.doctor_name || '').toLowerCase().includes(q) ||
      (a.department_name || '').toLowerCase().includes(q) ||
      a.appointment_date.includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {canBook && (showForm || defaultOpenForm) && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-lg font-bold text-slate-900 font-display">Book Appointment</h2>
              <p className="text-sm text-slate-500">
                Choose department, doctor, date, and available slot. Double bookings are automatically blocked.
              </p>
            </div>
            {!defaultOpenForm && (
              <button type="button" onClick={() => setShowForm(false)} className={btnSecondary}>
                Close
              </button>
            )}
          </div>

          <form onSubmit={handleBook} noValidate className="mt-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {!isPatient && (
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Patient *</label>
                  <select
                    value={patientId}
                    onChange={(e) => setPatientId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Select patient...</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.patient_code})
                      </option>
                    ))}
                  </select>
                  <FormError message={errors.patientId || ''} />
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Department *</label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className={inputClass}
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <FormError message={errors.departmentId || ''} />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Doctor *</label>
                <select
                  value={doctorId}
                  onChange={(e) => setDoctorId(e.target.value)}
                  className={inputClass}
                >
                  {deptDoctors.length === 0 && <option value="">No doctors in this department</option>}
                  {deptDoctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name} {doc.status === 'On Leave' ? '(On Leave)' : `· ${formatCurrency(doc.fees)}`}
                    </option>
                  ))}
                </select>
                <FormError message={errors.doctorId || ''} />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Date *</label>
                <input
                  type="date"
                  value={date}
                  min={getTodayISO()}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputClass}
                />
                <FormError message={errors.date || ''} />
              </div>
            </div>

            {selectedDoctor && (
              <div className="p-3.5 rounded-lg bg-sky-50/70 border border-sky-200 text-sm flex flex-wrap gap-x-6 gap-y-1 text-slate-700">
                <span>
                  <strong className="text-slate-900">{selectedDoctor.name}</strong> · Room {selectedDoctor.room_number}
                </span>
                <span>Timing: {selectedDoctor.timing}</span>
                <span>Fee: <strong className="font-mono">{formatCurrency(selectedDoctor.fees)}</strong></span>
                <StatusBadge status={selectedDoctor.status} />
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">
                Select Time Slot * <span className="font-normal text-slate-500">(Booked slots are disabled)</span>
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-2">
                {TIME_SLOTS.map((slot) => {
                  const isBooked = bookedSlots.includes(slot);
                  const isSelected = timeSlot === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={isBooked}
                      onClick={() => setTimeSlot(slot)}
                      className={`px-2 py-2.5 text-xs font-semibold rounded-lg border font-mono tabular-nums transition-colors ${
                        isBooked
                          ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                          : isSelected
                          ? 'bg-[#0B4F8C] text-white border-[#0B4F8C] cursor-pointer'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-[#0B4F8C] hover:bg-sky-50 cursor-pointer'
                      }`}
                    >
                      {slot}
                    </button>
                  );
                })}
              </div>
              <FormError message={errors.timeSlot || ''} />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Reason / Symptoms</label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={textareaClass}
                placeholder="Describe symptoms or visit reason"
              />
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={submitting} className={btnGreen}>
                <CalendarPlus className="w-4 h-4" />
                {submitting ? 'Booking...' : 'Confirm Appointment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Appointments List */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search appointments by patient, doctor, department, or date..."
            className="w-full sm:w-96"
          />
          {canBook && !showForm && !defaultOpenForm && (
            <button type="button" onClick={() => setShowForm(true)} className={btnGreen}>
              <CalendarPlus className="w-4 h-4" />
              Book Appointment
            </button>
          )}
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            Loading appointments...
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No appointments found"
            description={canBook ? 'Book a new appointment above.' : 'No appointments scheduled yet.'}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Date &amp; Slot</th>
                    {!isPatient && <th className="px-4 py-3">Patient</th>}
                    <th className="px-4 py-3">Doctor &amp; Dept</th>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{formatDateShort(a.appointment_date)}</p>
                        <p className="text-xs font-mono text-[#0B4F8C] tabular-nums">{a.time_slot}</p>
                      </td>
                      {!isPatient && (
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{a.patient_name}</p>
                          <p className="text-xs font-mono text-slate-500">{a.patient_code}</p>
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{a.doctor_name}</p>
                        <p className="text-xs text-slate-500">{a.department_name}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700 tabular-nums">{a.room_number}</td>
                      <td className="px-4 py-3 text-slate-600 max-w-[200px] truncate">{a.reason || '—'}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {a.status === 'Scheduled' && (
                          <div className="inline-flex items-center gap-1.5">
                            {!isPatient && (
                              <button
                                type="button"
                                onClick={() => updateStatus(a.id, 'Completed')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Done
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setCancelTarget(a)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Cancel
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="Cancel Appointment"
        message={`Cancel appointment with ${cancelTarget?.doctor_name} on ${formatDateShort(cancelTarget?.appointment_date)} at ${cancelTarget?.time_slot}?`}
        confirmLabel="Cancel Appointment"
        onConfirm={() => cancelTarget && updateStatus(cancelTarget.id, 'Cancelled')}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
