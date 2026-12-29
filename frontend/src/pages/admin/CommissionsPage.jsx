import React, { useState, useEffect, useCallback } from 'react';
import { Percent, CheckCircle2, Wallet, Clock } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatETB } from '../../utils/format';
import StatCard from '../../components/StatCard';
import Modal from '../../components/Modal';
import { StatusBadge, LoadingSpinner } from '../../components/CommonUI';

export default function CommissionsPage() {
  const { toast } = useSystem();
  const { formatDateTime } = useLanguage();
  const [data, setData] = useState(null);
  const [payments, setPayments] = useState([]);
  const [monthFilter, setMonthFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', paymentMethod: 'cash', reference: '', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, pRes] = await Promise.all([
        api.get('/commissions', { params: { month: monthFilter || undefined } }),
        api.get('/commissions/payments'),
      ]);
      setData(cRes.data);
      setPayments(pRes.data.payments || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [monthFilter, toast]);

  useEffect(() => { load(); }, [load]);

  const handlePayMonthly = async (e) => {
    e.preventDefault();
    try {
      await api.post('/commissions/pay-monthly', {
        cashierId: payTarget.cashierId,
        earnedMonth: payTarget.earnedMonth,
        ...payForm,
      });
      toast('Monthly commission payout recorded (not double-counted in profit).', 'success');
      setPayTarget(null);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  if (loading && !data) return <LoadingSpinner />;
  const s = data?.summary || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Commission Management</h1>
          <p className="text-xs text-slate-500">
            Formula: (Actual Price − Base Price) × Rate · Payouts are <strong>MONTHLY ONLY</strong>.
          </p>
        </div>
        <input
          type="month"
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="kayo-input !w-auto"
        />
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Earned" value={formatETB(s.totalEarned)} icon={Percent} accent="blue" />
        <StatCard title="Paid (Settled)" value={formatETB(s.totalPaid)} icon={CheckCircle2} accent="emerald" />
        <StatCard title="Unpaid (Liability)" value={formatETB(s.totalUnpaid)} icon={Clock} accent="amber" />
        <StatCard title="Reversed (Refunds)" value={formatETB(s.totalReversed)} icon={Wallet} accent="rose" />
      </div>

      {/* Monthly Payout Summary */}
      <div className="kayo-card p-5 space-y-3">
        <h2 className="font-bold text-sm">Monthly Commission Liability by Cashier</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-slate-500 border-b">
              <tr>
                <th className="text-start py-2">Cashier</th>
                <th className="text-center py-2">Earned Month</th>
                <th className="text-end py-2">Earned</th>
                <th className="text-end py-2">Paid</th>
                <th className="text-end py-2">Reversed</th>
                <th className="text-end py-2">Unpaid</th>
                <th className="text-end py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {(data?.byCashierMonth || []).map((row) => (
                <tr key={`${row.cashierId}-${row.earnedMonth}`} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-2.5 font-semibold">{row.cashierName}</td>
                  <td className="py-2.5 text-center font-mono text-xs">{row.earnedMonth}</td>
                  <td className="py-2.5 text-end">{formatETB(row.earnedAmount, false)}</td>
                  <td className="py-2.5 text-end text-emerald-600">{formatETB(row.paidAmount, false)}</td>
                  <td className="py-2.5 text-end text-slate-500">{formatETB(row.reversedAmount, false)}</td>
                  <td className="py-2.5 text-end font-bold text-amber-600">{formatETB(row.unpaidAmount, false)}</td>
                  <td className="py-2.5 text-end">
                    {row.unpaidAmount > 0 ? (
                      <button
                        onClick={() => {
                          setPayTarget(row);
                          setPayForm({ amount: String(row.unpaidAmount), paymentMethod: 'cash', reference: '', notes: '' });
                        }}
                        className="kayo-btn-primary !py-1.5 !px-3 text-xs"
                      >
                        Pay Monthly
                      </button>
                    ) : (
                      <StatusBadge status="paid" />
                    )}
                  </td>
                </tr>
              ))}
              {(data?.byCashierMonth || []).length === 0 && (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400 text-xs">No commissions recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payout History */}
      {payments.length > 0 && (
        <div className="kayo-card p-5 space-y-3">
          <h2 className="font-bold text-sm">Monthly Payout History</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="uppercase text-slate-500 border-b">
                <tr>
                  <th className="text-start py-2">Cashier</th>
                  <th className="text-center py-2">Month</th>
                  <th className="text-end py-2">Amount</th>
                  <th className="text-center py-2">Method</th>
                  <th className="text-start py-2">Paid At</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p._id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2 font-semibold">{p.cashierName}</td>
                    <td className="py-2 text-center font-mono">{p.earnedMonth}</td>
                    <td className="py-2 text-end font-bold text-emerald-600">{formatETB(p.amount, false)}</td>
                    <td className="py-2 text-center uppercase">{p.paymentMethod.replace('_', ' ')}</td>
                    <td className="py-2 text-slate-500">{formatDateTime(p.paidAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Monthly Payout — ${payTarget?.cashierName} (${payTarget?.earnedMonth})`}>
        <form onSubmit={handlePayMonthly} className="space-y-3">
          <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-xs text-kayo-blue dark:text-blue-300">
            Paying this reduces the accrued liability & cash/bank balance. It will NOT deduct commission from Net Profit a second time.
          </div>
          <div><label className="kayo-label">Amount (ETB, max {payTarget?.unpaidAmount})</label><input type="number" step="0.01" min="0.01" max={payTarget?.unpaidAmount} required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="kayo-input" /></div>
          <div>
            <label className="kayo-label">Method</label>
            <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })} className="kayo-input">
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="mobile_payment">Mobile Payment</option>
            </select>
          </div>
          <div><label className="kayo-label">Reference</label><input value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} className="kayo-input" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayTarget(null)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Confirm Monthly Payout</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
