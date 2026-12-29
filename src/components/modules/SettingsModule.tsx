import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import type { HospitalSettings } from '../../types/hms';
import { apiRequest } from '../../utils/api';
import { useToast } from '../../context/ToastContext';
import { btnPrimary, inputClass } from '../ui/Common';

export function SettingsModule() {
  const { showSuccess, showError } = useToast();
  const [form, setForm] = useState({
    hospital_name: '',
    emergency_number: '',
    general_phone: '',
    email: '',
    address: '',
    opd_hours: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void apiRequest<{ settings: HospitalSettings }>('/api/hospital/settings')
      .then((res) => {
        if (res.settings) {
          setForm({
            hospital_name: res.settings.hospital_name,
            emergency_number: res.settings.emergency_number,
            general_phone: res.settings.general_phone,
            email: res.settings.email,
            address: res.settings.address,
            opd_hours: res.settings.opd_hours,
          });
        }
      })
      .catch(() => showError('Unable to load hospital settings.'));
  }, [showError]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.hospital_name.trim() || !form.emergency_number.trim()) {
      showError('Hospital name and emergency number are required.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/hospital/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      showSuccess(res.message);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl bg-white border border-slate-200 rounded-xl p-6">
      <h2 className="text-lg font-bold text-slate-900 font-display">Hospital Information</h2>
      <p className="text-sm text-slate-500 mt-0.5">
        Changes here update the public Home Page and printed hospital slips.
      </p>

      <form onSubmit={handleSave} className="mt-6 space-y-4">
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">Hospital Name *</label>
          <input
            type="text"
            value={form.hospital_name}
            onChange={(e) => setForm({ ...form, hospital_name: e.target.value })}
            className={inputClass}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Emergency Number *</label>
            <input
              type="text"
              value={form.emergency_number}
              onChange={(e) => setForm({ ...form, emergency_number: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Reception Phone</label>
            <input
              type="text"
              value={form.general_phone}
              onChange={(e) => setForm({ ...form, general_phone: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">Official Email *</label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">Address</label>
          <input
            type="text"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">OPD Hours</label>
          <input
            type="text"
            value={form.opd_hours}
            onChange={(e) => setForm({ ...form, opd_hours: e.target.value })}
            className={inputClass}
          />
        </div>
        <div className="pt-2">
          <button type="submit" disabled={saving} className={btnPrimary}>
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
