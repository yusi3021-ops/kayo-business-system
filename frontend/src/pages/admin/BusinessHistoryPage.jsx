import React, { useState, useEffect, useCallback } from 'react';
import { History, Play } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatETB } from '../../utils/format';
import { getTodayYMDAddis } from '../../utils/calendar';
import { LoadingSpinner, EmptyState } from '../../components/CommonUI';

export default function BusinessHistoryPage() {
  const { toast } = useSystem();
  const { formatDate, formatDateTime } = useLanguage();
  const [closings, setClosings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [manualDate, setManualDate] = useState(getTodayYMDAddis());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/closings');
      setClosings(data.closings || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const runClosing = async () => {
    try {
      const { data } = await api.post('/closings/run', { businessDate: manualDate });
      toast(data.message, data.alreadyClosed ? 'info' : 'success');
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Business History & Daily Closings</h1>
          <p className="text-xs text-slate-500">Permanent daily closing snapshots saved automatically at your configured business-day end time.</p>
        </div>
        <div className="flex items-center gap-2">
          <input type="date" value={manualDate} onChange={(e) => setManualDate(e.target.value)} className="kayo-input !w-auto !py-2 text-xs" />
          <button onClick={runClosing} className="kayo-btn-primary !py-2 text-xs">
            <Play className="w-3.5 h-3.5" /> Close Day
          </button>
        </div>
      </div>

      {loading ? <LoadingSpinner /> : closings.length === 0 ? (
        <div className="kayo-card"><EmptyState icon={History} title="No daily closings saved yet" description="Closings run automatically when each business day ends, or you can manually close a day above." /></div>
      ) : (
        <div className="kayo-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
              <tr>
                <th className="text-start px-4 py-3">Business Date</th>
                <th className="text-center px-3 py-3">Window</th>
                <th className="text-end px-3 py-3">Net Revenue</th>
                <th className="text-end px-3 py-3">COGS</th>
                <th className="text-end px-3 py-3">Gross Profit</th>
                <th className="text-end px-3 py-3">Expenses</th>
                <th className="text-end px-3 py-3">Commission</th>
                <th className="text-end px-3 py-3">Net Profit</th>
                <th className="text-end px-4 py-3">Txns / Closed</th>
              </tr>
            </thead>
            <tbody>
              {closings.map((c) => (
                <tr key={c._id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-3 font-bold">{formatDate(c.businessDate)}</td>
                  <td className="px-3 py-3 text-center font-mono">{c.configuredStartTime}–{c.configuredEndTime}</td>
                  <td className="px-3 py-3 text-end font-semibold">{formatETB(c.netRevenue, false)}</td>
                  <td className="px-3 py-3 text-end">{formatETB(c.cogs, false)}</td>
                  <td className="px-3 py-3 text-end text-emerald-600">{formatETB(c.grossProfit, false)}</td>
                  <td className="px-3 py-3 text-end text-rose-600">{formatETB(c.operatingExpenses, false)}</td>
                  <td className="px-3 py-3 text-end text-kayo-blue dark:text-blue-400">{formatETB(c.commissionEarned, false)}</td>
                  <td className="px-3 py-3 text-end font-extrabold">{formatETB(c.netProfit, false)}</td>
                  <td className="px-4 py-3 text-end text-slate-500">
                    {c.transactionCount} txns · {c.closedByType}
                    <div>{formatDateTime(c.closedAt)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
