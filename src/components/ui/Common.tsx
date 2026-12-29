import React from 'react';
import { AlertTriangle, Search, X } from 'lucide-react';
import { getDoctorImage } from '../../utils/assets';

export type BadgeStatus =
  | 'Waiting'
  | 'Serving'
  | 'Done'
  | 'Paid'
  | 'Unpaid'
  | 'Available'
  | 'On Leave'
  | 'Scheduled'
  | 'Completed'
  | 'Cancelled'
  | 'Active'
  | 'Inactive'
  | 'Low Stock'
  | 'In Stock';

const BADGE_STYLES: Record<BadgeStatus, string> = {
  Waiting: 'bg-amber-100 text-amber-900 border-amber-200',
  Serving: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  Done: 'bg-slate-200 text-slate-700 border-slate-300',
  Paid: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  Unpaid: 'bg-red-100 text-red-900 border-red-200',
  Available: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'On Leave': 'bg-amber-50 text-amber-800 border-amber-200',
  Scheduled: 'bg-sky-50 text-sky-900 border-sky-200',
  Completed: 'bg-slate-200 text-slate-700 border-slate-300',
  Cancelled: 'bg-red-50 text-red-800 border-red-200',
  Active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  'Low Stock': 'bg-red-100 text-red-900 border-red-200',
  'In Stock': 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

export function StatusBadge({ status }: { status: string }) {
  const style =
    BADGE_STYLES[status as BadgeStatus] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-semibold rounded border whitespace-nowrap ${style}`}
    >
      {status}
    </span>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search...',
  className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-10 pl-9 pr-8 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0B4F8C] transition-colors"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
          aria-label="Clear search"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  maxWidth = 'max-w-xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]">
      <div
        className={`w-full ${maxWidth} bg-white border border-slate-200 rounded-xl shadow-xl max-h-[90vh] flex flex-col overflow-hidden`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70">
          <h3 className="text-lg font-bold text-slate-900 font-display">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="no-print fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
      <div
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl p-6"
        role="alertdialog"
        aria-modal="true"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <div className="flex-1">
            <h3 className="text-base font-bold text-slate-900 font-display">{title}</h3>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60 transition-colors"
          >
            {busy ? 'Please wait...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  accent = 'blue',
  icon,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  accent?: 'blue' | 'green' | 'amber' | 'slate' | 'red';
  icon?: React.ReactNode;
}) {
  const accentMap = {
    blue: 'bg-sky-50 text-[#0B4F8C] border-sky-200',
    green: 'bg-emerald-50 text-[#0F766E] border-emerald-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
    red: 'bg-red-50 text-red-700 border-red-200',
  };
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900 font-display tabular-nums">
          {value}
        </p>
        {subtext && <p className="mt-1 text-xs text-slate-500">{subtext}</p>}
      </div>
      {icon && (
        <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${accentMap[accent]}`}>
          {icon}
        </div>
      )}
    </div>
  );
}

export function DoctorAvatar({
  name,
  avatarKey,
  size = 'md',
}: {
  name: string;
  avatarKey?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const img = getDoctorImage(avatarKey);
  const sizeClass =
    size === 'lg' ? 'w-16 h-16 text-lg' : size === 'sm' ? 'w-9 h-9 text-xs' : 'w-12 h-12 text-sm';
  const initials = name
    .replace(/^Dr\.?\s*/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || '')
    .join('');

  if (img) {
    return (
      <img
        src={img}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover object-top border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-[#E0F2FE] text-[#0B4F8C] border border-[#BAE6FD] font-bold font-display flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      {initials || 'DR'}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center bg-white border border-dashed border-slate-300 rounded-xl">
      <p className="text-base font-semibold text-slate-900 font-display">{title}</p>
      <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p className="mt-1 text-xs font-medium text-red-600" role="alert">
      {message}
    </p>
  );
}

export const inputClass =
  'w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0B4F8C] disabled:bg-slate-100 disabled:text-slate-500';

export const textareaClass =
  'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0B4F8C]';

export const btnPrimary =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B4F8C] rounded-lg hover:bg-[#093E70] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export const btnGreen =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F766E] rounded-lg hover:bg-[#0D5F59] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export const btnSecondary =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export const btnDanger =
  'inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer';
