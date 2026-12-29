import React from 'react';
import { Loader2 } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading...' }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-500">
      <Loader2 className="w-8 h-8 animate-spin text-kayo-blue" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function EmptyState({ title = 'No data yet', description = '', icon: Icon }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center px-4">
      {Icon && (
        <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-3">
          <Icon className="w-6 h-6" />
        </div>
      )}
      <p className="font-semibold text-slate-800 dark:text-slate-200">{title}</p>
      {description && <p className="text-xs text-slate-500 mt-1 max-w-sm">{description}</p>}
    </div>
  );
}

export function StatusBadge({ status }) {
  const map = {
    active: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    completed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    paid: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    approved: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    resolved: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    pending: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    in_review: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    partially_paid: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    partially_refunded: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    open: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    closed_pending_approval: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    suspended: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    deactivated: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    inactive: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    unpaid: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    refunded: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    cancelled: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    rejected: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    reversed: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    flagged: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  };
  return (
    <span className={`kayo-badge ${map[status] || 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
      {String(status || '').replace(/_/g, ' ')}
    </span>
  );
}
