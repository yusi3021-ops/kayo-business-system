import React, { useState, useEffect } from 'react';
import { Percent, CheckCircle2, Clock } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatETB } from '../../utils/format';
import StatCard from '../../components/StatCard';
import { StatusBadge, LoadingSpinner } from '../../components/CommonUI';

export default function CashierCommissionPage() {
  const { hasPermission } = useAuth();
  const { toast } = useSystem();
  const { formatDateTime } = useLanguage();
  const showRate = hasPermission('commission.rate.view');
  const showMoney = hasPermission('commission.amount.view');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/commissions')
      .then((res) => setData(res.data))
      .catch((err) => toast(getApiError(err), 'error'))
      .finally(() => setLoading(false));
  }, [toast]);

  if (loading) return <LoadingSpinner />;
  const s = data?.summary || {};

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold">My Commission</h1>
        <p className="text-xs text-slate-500">Read-only view. Payouts are processed monthly by Admin.</p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {showRate && <StatCard title="My Commission Rate" value={`${s.currentRate ?? 0}%`} icon={Percent} accent="blue" />}
        {showMoney && (
          <>
            <StatCard title="Total Accumulated" value={formatETB(s.totalEarned)} icon={Percent} accent="emerald" />
            <StatCard title="Paid" value={formatETB(s.totalPaid)} icon={CheckCircle2} accent="blue" />
            <StatCard title="Unpaid" value={formatETB(s.totalUnpaid)} icon={Clock} accent="amber" />
          </>
        )}
      </div>

      {showMoney && (
        <div className="kayo-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
              <tr>
                <th className="text-start px-4 py-3">Receipt / Date</th>
                <th className="text-start px-4 py-3">Product</th>
                <th className="text-end px-4 py-3">Qty</th>
                {showRate && <th className="text-end px-4 py-3">Rate</th>}
                <th className="text-end px-4 py-3">Earned</th>
                <th className="text-end px-4 py-3">Unpaid</th>
                <th className="text-center px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {(data?.commissions || []).map((c) => (
                <tr key={c._id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-2.5"><span className="font-mono font-bold">{c.receiptNumber}</span><div className="text-slate-400">{formatDateTime(c.saleDate)}</div></td>
                  <td className="px-4 py-2.5 font-semibold">{c.productName}</td>
                  <td className="px-4 py-2.5 text-end">{c.quantity}</td>
                  {showRate && <td className="px-4 py-2.5 text-end">{c.commissionRate}%</td>}
                  <td className="px-4 py-2.5 text-end font-bold">{formatETB(c.earnedAmount, false)}</td>
                  <td className="px-4 py-2.5 text-end text-amber-600">{formatETB(c.unpaidAmount, false)}</td>
                  <td className="px-4 py-2.5 text-center"><StatusBadge status={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
