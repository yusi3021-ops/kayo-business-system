import React from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar } from 'lucide-react';

export default function PeriodSwitcher({ value, onChange }) {
  const { t } = useTranslation();
  const periods = ['daily', 'weekly', 'monthly', 'yearly', 'custom'];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex flex-wrap bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
        {periods.map((p) => {
          const active = value.period === p;
          return (
            <button
              key={p}
              type="button"
              onClick={() => onChange({ ...value, period: p })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 ${
                active
                  ? 'bg-kayo-blue text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t(`period.${p}`)}
            </button>
          );
        })}
      </div>

      {value.period === 'custom' ? (
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={value.startDate || ''}
            onChange={(e) => onChange({ ...value, startDate: e.target.value })}
            className="kayo-input !w-auto !py-1.5 text-xs"
          />
          <span className="text-xs text-slate-400">→</span>
          <input
            type="date"
            value={value.endDate || ''}
            onChange={(e) => onChange({ ...value, endDate: e.target.value })}
            className="kayo-input !w-auto !py-1.5 text-xs"
          />
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-slate-400" />
          <input
            type="date"
            value={value.date || ''}
            onChange={(e) => onChange({ ...value, date: e.target.value })}
            className="kayo-input !w-auto !py-1.5 text-xs"
          />
        </div>
      )}
    </div>
  );
}
