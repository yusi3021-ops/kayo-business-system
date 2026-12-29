import React, { useState, useEffect, useCallback } from 'react';
import { FileDown, FileSpreadsheet, TrendingUp, BarChart3 } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatETB } from '../../utils/format';
import { getTodayYMDAddis } from '../../utils/calendar';
import PeriodSwitcher from '../../components/PeriodSwitcher';
import StatCard from '../../components/StatCard';
import { LoadingSpinner } from '../../components/CommonUI';

export default function ReportsPage() {
  const { toast } = useSystem();
  const { formatDate } = useLanguage();
  const [periodState, setPeriodState] = useState({
    period: 'monthly', date: getTodayYMDAddis(), startDate: getTodayYMDAddis(), endDate: getTodayYMDAddis(),
  });
  const [tab, setTab] = useState('financial');
  const [report, setReport] = useState(null);
  const [prodPerf, setProdPerf] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, pRes] = await Promise.all([
        api.get('/reports/financial', { params: periodState }),
        api.get('/reports/products', { params: periodState }),
      ]);
      setReport(rRes.data.report);
      setProdPerf(pRes.data.products || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [periodState, toast]);

  useEffect(() => { load(); }, [load]);

  const downloadExport = async (format) => {
    try {
      const res = await api.get('/reports/export', {
        params: { ...periodState, format },
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `kayo-report-${periodState.period}.${format === 'excel' ? 'xlsx' : 'pdf'}`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast(`Exported ${format.toUpperCase()} report.`, 'success');
    } catch (err) {
      toast(getApiError(err, 'Export failed.'), 'error');
    }
  };

  const s = report?.summary || {};
  const cmp = report?.comparison;

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Financial Reports & Export</h1>
          <p className="text-xs text-slate-500">
            {report?.bounds && `${formatDate(report.bounds.startBusinessDate)} → ${formatDate(report.bounds.endBusinessDate)} · Computed from actual saved transactions`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PeriodSwitcher value={periodState} onChange={setPeriodState} />
          <button onClick={() => downloadExport('pdf')} className="kayo-btn-primary !py-2 text-xs">
            <FileDown className="w-4 h-4" /> PDF
          </button>
          <button onClick={() => downloadExport('excel')} className="kayo-btn-secondary !py-2 text-xs">
            <FileSpreadsheet className="w-4 h-4" /> Excel
          </button>
        </div>
      </div>

      <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
        <button onClick={() => setTab('financial')} className={`px-4 py-1.5 rounded-lg text-xs font-bold ${tab === 'financial' ? 'bg-kayo-blue text-white' : 'text-slate-600 dark:text-slate-300'}`}>
          Financial Summary
        </button>
        <button onClick={() => setTab('products')} className={`px-4 py-1.5 rounded-lg text-xs font-bold ${tab === 'products' ? 'bg-kayo-blue text-white' : 'text-slate-600 dark:text-slate-300'}`}>
          Product Performance ({prodPerf.length})
        </button>
      </div>

      {loading ? <LoadingSpinner /> : tab === 'financial' ? (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard title="Net Revenue" value={formatETB(s.netRevenue)} trend={cmp?.revenueGrowthPct ?? null} subtitle={cmp ? 'vs prior month' : `Refunds: ${formatETB(s.refundsTotal, false)}`} icon={TrendingUp} accent="blue" />
            <StatCard title="COGS" value={formatETB(s.cogs)} icon={BarChart3} accent="slate" />
            <StatCard title="Gross Profit" value={formatETB(s.grossProfit)} icon={TrendingUp} accent="emerald" />
            <StatCard title="Net Profit" value={formatETB(s.netProfit)} trend={cmp?.profitGrowthPct ?? null} subtitle={cmp ? 'vs prior month' : 'After exp & comm'} icon={TrendingUp} accent={s.netProfit >= 0 ? 'emerald' : 'rose'} />
            <StatCard title="Operating Expenses" value={formatETB(s.operatingExpenses)} trend={cmp?.expenseGrowthPct ?? null} accent="rose" />
            <StatCard title="Commission Earned" value={formatETB(s.commissionEarned)} subtitle={`Paid: ${formatETB(s.commissionPaid, false)}`} accent="blue" />
            <StatCard title="Stock Purchases" value={formatETB(s.stockPurchaseTotal)} subtitle="Capitalized asset" accent="slate" />
            <StatCard title="Supplier Payables" value={formatETB(s.outstandingPayables)} subtitle="Outstanding balance" accent="amber" />
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            <div className="kayo-card p-5">
              <h3 className="font-bold text-sm mb-3">Expense Categories</h3>
              {(report?.expenseByCategory || []).map((e) => (
                <div key={e.category} className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <span>{e.category}</span>
                  <span className="font-bold text-rose-600">{formatETB(e.amount)}</span>
                </div>
              ))}
              {(report?.expenseByCategory || []).length === 0 && <p className="text-xs text-slate-400 py-6 text-center">No expenses in period</p>}
            </div>

            <div className="kayo-card p-5">
              <h3 className="font-bold text-sm mb-3">Cashier Breakdown</h3>
              {(report?.cashierBreakdown || []).map((c) => (
                <div key={c.cashierName} className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <p className="font-semibold">{c.cashierName}</p>
                    <p className="text-slate-500">{c.transactions} txns</p>
                  </div>
                  <div className="text-end">
                    <p className="font-bold">{formatETB(c.revenue, false)}</p>
                    <p className="text-kayo-blue dark:text-blue-400">Comm: {formatETB(c.commission, false)}</p>
                  </div>
                </div>
              ))}
              {(report?.cashierBreakdown || []).length === 0 && <p className="text-xs text-slate-400 py-6 text-center">No sales in period</p>}
            </div>
          </div>
        </div>
      ) : (
        <div className="kayo-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
              <tr>
                <th className="text-start px-4 py-3">Product</th>
                <th className="text-end px-3 py-3">Purchased</th>
                <th className="text-end px-3 py-3">Sold</th>
                <th className="text-end px-3 py-3">Stock</th>
                <th className="text-end px-3 py-3">Returned</th>
                <th className="text-end px-3 py-3">Damaged</th>
                <th className="text-end px-3 py-3">Revenue</th>
                <th className="text-end px-3 py-3">COGS</th>
                <th className="text-end px-3 py-3">Gross Profit</th>
                <th className="text-end px-4 py-3">Comm Paid</th>
              </tr>
            </thead>
            <tbody>
              {prodPerf.map((p) => (
                <tr key={p.productId} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-2.5 font-semibold">{p.name}<span className="block text-[10px] text-slate-400 font-mono">{p.productCode}</span></td>
                  <td className="px-3 py-2.5 text-end">{p.totalPurchased}</td>
                  <td className="px-3 py-2.5 text-end font-bold">{p.totalSold}</td>
                  <td className="px-3 py-2.5 text-end">{p.currentStock}</td>
                  <td className="px-3 py-2.5 text-end text-amber-600">{p.returnedQuantity}</td>
                  <td className="px-3 py-2.5 text-end text-rose-600">{p.damagedQuantity}</td>
                  <td className="px-3 py-2.5 text-end font-semibold">{formatETB(p.revenue, false)}</td>
                  <td className="px-3 py-2.5 text-end">{formatETB(p.cogs, false)}</td>
                  <td className="px-3 py-2.5 text-end font-bold text-emerald-600">{formatETB(p.grossProfit, false)}</td>
                  <td className="px-4 py-2.5 text-end text-kayo-blue dark:text-blue-400">{formatETB(p.commissionPaid, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
