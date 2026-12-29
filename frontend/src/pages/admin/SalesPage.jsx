import React, { useState, useEffect, useCallback } from 'react';
import { Receipt, Search, RotateCcw, Ban } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatETB } from '../../utils/format';
import { getTodayYMDAddis } from '../../utils/calendar';
import PeriodSwitcher from '../../components/PeriodSwitcher';
import ReceiptModal from '../../components/ReceiptModal';
import Modal from '../../components/Modal';
import { StatusBadge, LoadingSpinner, EmptyState } from '../../components/CommonUI';

export default function SalesPage() {
  const { user, hasPermission } = useAuth();
  const { toast } = useSystem();
  const { formatDateTime } = useLanguage();
  const isAdmin = user?.role === 'ADMIN';

  const [periodState, setPeriodState] = useState({
    period: 'monthly', date: getTodayYMDAddis(), startDate: getTodayYMDAddis(), endDate: getTodayYMDAddis(),
  });
  const [search, setSearch] = useState('');
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [receiptSale, setReceiptSale] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundQtyMap, setRefundQtyMap] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/sales', { params: { ...periodState, search: search || undefined } });
      setSales(data.sales || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [periodState, search, toast]);

  useEffect(() => { load(); }, [load]);

  const handleCancel = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/sales/${cancelTarget._id}/cancel`, { reason: cancelReason });
      toast('Sale cancelled, stock restored, and commission reversed.', 'success');
      setCancelTarget(null);
      setCancelReason('');
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const handleRefund = async (e) => {
    e.preventDefault();
    try {
      const items = Object.entries(refundQtyMap)
        .filter(([, q]) => Number(q) > 0)
        .map(([productId, quantity]) => ({ productId, quantity: Number(quantity), restock: true }));
      if (items.length === 0) return toast('Enter refund quantity for at least one item.', 'warning');
      await api.post(`/sales/${refundTarget._id}/refund`, { items, reason: refundReason, paymentMethod: 'cash' });
      toast('Refund processed successfully.', 'success');
      setRefundTarget(null);
      setRefundReason('');
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold">Sales History</h1>
        <PeriodSwitcher value={periodState} onChange={setPeriodState} />
      </div>

      <div className="kayo-card p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search receipt #, cashier, or customer..." className="kayo-input ps-10" />
        </div>
      </div>

      {loading ? <LoadingSpinner /> : sales.length === 0 ? (
        <div className="kayo-card"><EmptyState icon={Receipt} title="No sales found for this period" /></div>
      ) : (
        <div className="kayo-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="text-start px-4 py-3">Receipt</th>
                <th className="text-start px-4 py-3">Cashier</th>
                <th className="text-center px-4 py-3">Method</th>
                <th className="text-end px-4 py-3">Total</th>
                {(isAdmin || hasPermission('commission.amount.view')) && <th className="text-end px-4 py-3">Commission</th>}
                <th className="text-center px-4 py-3">Status</th>
                <th className="text-end px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((s) => (
                <tr key={s._id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-3">
                    <p className="font-mono text-xs font-bold">{s.receiptNumber}</p>
                    <p className="text-[11px] text-slate-500">{formatDateTime(s.saleDate)}</p>
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold">{s.cashierName}</td>
                  <td className="px-4 py-3 text-center text-xs uppercase">{s.paymentMethod.replace('_', ' ')}</td>
                  <td className="px-4 py-3 text-end font-bold">{formatETB(s.totalAmount, false)}</td>
                  {(isAdmin || hasPermission('commission.amount.view')) && (
                    <td className="px-4 py-3 text-end text-xs font-semibold text-kayo-blue dark:text-blue-400">
                      {formatETB(s.totalCommission || 0, false)}
                    </td>
                  )}
                  <td className="px-4 py-3 text-center"><StatusBadge status={s.status} /></td>
                  <td className="px-4 py-3 text-end space-x-1.5 whitespace-nowrap">
                    <button onClick={() => setReceiptSale(s)} className="kayo-btn-secondary !px-2.5 !py-1.5 text-xs">Receipt</button>
                    {isAdmin && s.status !== 'cancelled' && s.status !== 'refunded' && (
                      <>
                        <button
                          onClick={() => {
                            setRefundTarget(s);
                            setRefundReason('');
                            const map = {};
                            (s.items || []).forEach((it) => { map[it.productId] = 0; });
                            setRefundQtyMap(map);
                          }}
                          className="kayo-btn-secondary !px-2.5 !py-1.5 text-xs text-amber-700"
                          title="Refund"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => { setCancelTarget(s); setCancelReason(''); }}
                          className="kayo-btn-secondary !px-2.5 !py-1.5 text-xs text-rose-600"
                          title="Cancel"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ReceiptModal
        open={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
        sale={receiptSale}
        showCommission={isAdmin || hasPermission('commission.amount.view')}
      />

      <Modal open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} title={`Cancel Sale ${cancelTarget?.receiptNumber}`}>
        <form onSubmit={handleCancel} className="space-y-4">
          <p className="text-xs text-slate-500">Original record is preserved in history. Stock will be restored and commissions reversed.</p>
          <textarea required rows={2} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Cancellation reason..." className="kayo-input" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCancelTarget(null)} className="kayo-btn-secondary">Back</button>
            <button type="submit" className="kayo-btn-danger">Confirm Cancel</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(refundTarget)} onClose={() => setRefundTarget(null)} title={`Refund Sale ${refundTarget?.receiptNumber}`}>
        <form onSubmit={handleRefund} className="space-y-3">
          {(refundTarget?.items || []).map((it) => {
            const max = it.quantity - (it.refundedQuantity || 0);
            return (
              <div key={it.productId} className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs">
                <div>
                  <p className="font-bold">{it.productName}</p>
                  <p className="text-slate-500">Max refundable: {max}</p>
                </div>
                <input
                  type="number" min="0" max={max}
                  value={refundQtyMap[it.productId] || 0}
                  onChange={(e) => setRefundQtyMap({ ...refundQtyMap, [it.productId]: e.target.value })}
                  className="kayo-input !w-20 text-center"
                />
              </div>
            );
          })}
          <textarea required rows={2} value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Refund reason..." className="kayo-input" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRefundTarget(null)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Process Refund</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
