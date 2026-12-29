import React, { useState, useEffect, useCallback } from 'react';
import { Plus, CreditCard, AlertTriangle, Truck } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatETB } from '../../utils/format';
import Modal from '../../components/Modal';
import StatCard from '../../components/StatCard';
import { StatusBadge, LoadingSpinner } from '../../components/CommonUI';

export default function SuppliersPage() {
  const { user } = useAuth();
  const { toast } = useSystem();
  const { formatDate } = useLanguage();
  const isAdmin = user?.role === 'ADMIN';

  const [suppliers, setSuppliers] = useState([]);
  const [payables, setPayables] = useState(null);
  const [loading, setLoading] = useState(true);
  const [supOpen, setSupOpen] = useState(false);
  const [payTarget, setPayTarget] = useState(null);
  const [supForm, setSupForm] = useState({ name: '', contactPerson: '', phone: '', email: '', address: '', notes: '' });
  const [payForm, setPayForm] = useState({ amount: '', paymentMethod: 'cash', reference: '', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sRes = await api.get('/suppliers');
      setSuppliers(sRes.data.suppliers || []);
      if (isAdmin) {
        const pRes = await api.get('/suppliers/payables');
        setPayables(pRes.data);
      }
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, toast]);

  useEffect(() => { load(); }, [load]);

  const createSupplier = async (e) => {
    e.preventDefault();
    try {
      await api.post('/suppliers', supForm);
      toast('Supplier added.', 'success');
      setSupOpen(false);
      setSupForm({ name: '', contactPerson: '', phone: '', email: '', address: '', notes: '' });
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const recordPayment = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/inventory/purchases/${payTarget._id}/payments`, payForm);
      toast('Supplier payment recorded!', 'success');
      setPayTarget(null);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Suppliers & Payables</h1>
          <p className="text-xs text-slate-500">Outstanding payables are tracked separately from operating cash expenses.</p>
        </div>
        {isAdmin && (
          <button onClick={() => setSupOpen(true)} className="kayo-btn-primary">
            <Plus className="w-4 h-4" /> Add Supplier
          </button>
        )}
      </div>

      {isAdmin && payables && (
        <div className="grid sm:grid-cols-3 gap-4">
          <StatCard title="Total Payable" value={formatETB(payables.summary.totalPayable)} subtitle={`${payables.summary.openCount} open invoice(s)`} icon={CreditCard} accent="blue" />
          <StatCard title="Due Soon" value={formatETB(payables.summary.dueSoonAmount)} icon={AlertTriangle} accent="amber" />
          <StatCard title="Overdue" value={formatETB(payables.summary.overdueAmount)} icon={AlertTriangle} accent="rose" />
        </div>
      )}

      {isAdmin && payables?.openPayables?.length > 0 && (
        <div className="kayo-card p-5 space-y-3">
          <h2 className="font-bold text-sm">Open Supplier Payables & Due Dates</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-slate-500 border-b">
                <tr>
                  <th className="text-start py-2">PO #</th>
                  <th className="text-start py-2">Supplier</th>
                  <th className="text-start py-2">Product</th>
                  <th className="text-end py-2">Outstanding</th>
                  <th className="text-center py-2">Due Date</th>
                  <th className="text-center py-2">Status</th>
                  <th className="text-end py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {payables.openPayables.map((p) => (
                  <tr key={p._id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2.5 font-mono text-xs font-bold">{p.purchaseNumber}</td>
                    <td className="py-2.5 text-xs font-semibold">{p.supplierName}</td>
                    <td className="py-2.5 text-xs">{p.productName}</td>
                    <td className="py-2.5 text-end font-bold text-rose-600">{formatETB(p.outstandingAmount, false)}</td>
                    <td className="py-2.5 text-center text-xs">
                      {p.dueDate ? formatDate(p.dueDate.slice(0, 10)) : 'No due date'}
                      {p.isOverdue && <span className="ms-1 kayo-badge bg-rose-100 text-rose-700">Overdue</span>}
                    </td>
                    <td className="py-2.5 text-center"><StatusBadge status={p.paymentStatus} /></td>
                    <td className="py-2.5 text-end">
                      <button
                        onClick={() => {
                          setPayTarget(p);
                          setPayForm({ amount: String(p.outstandingAmount), paymentMethod: 'cash', reference: '', notes: '' });
                        }}
                        className="kayo-btn-primary !py-1.5 !px-3 text-xs"
                      >
                        Pay
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="kayo-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-start px-5 py-3">Supplier</th>
              <th className="text-start px-5 py-3">Contact</th>
              <th className="text-start px-5 py-3">Phone</th>
              <th className="text-start px-5 py-3">Address</th>
              {isAdmin && <th className="text-end px-5 py-3">Outstanding Payable</th>}
            </tr>
          </thead>
          <tbody>
            {suppliers.map((s) => (
              <tr key={s._id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-5 py-3 font-semibold flex items-center gap-2"><Truck className="w-4 h-4 text-kayo-blue" />{s.name}</td>
                <td className="px-5 py-3 text-xs">{s.contactPerson || '—'}</td>
                <td className="px-5 py-3 text-xs">{s.phone || '—'}</td>
                <td className="px-5 py-3 text-xs text-slate-500">{s.address || '—'}</td>
                {isAdmin && (
                  <td className="px-5 py-3 text-end font-bold text-rose-600">{formatETB(s.outstandingPayable || 0, false)}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={supOpen} onClose={() => setSupOpen(false)} title="Add Supplier">
        <form onSubmit={createSupplier} className="space-y-3">
          <div><label className="kayo-label">Name</label><input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className="kayo-input" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="kayo-label">Contact Person</label><input value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} className="kayo-input" /></div>
            <div><label className="kayo-label">Phone</label><input value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className="kayo-input" /></div>
          </div>
          <div><label className="kayo-label">Email</label><input type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} className="kayo-input" /></div>
          <div><label className="kayo-label">Address</label><input value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} className="kayo-input" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSupOpen(false)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Save Supplier</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Pay Supplier — ${payTarget?.purchaseNumber || ''}`}>
        <form onSubmit={recordPayment} className="space-y-3">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs">
            Outstanding: <strong className="text-rose-600">{formatETB(payTarget?.outstandingAmount || 0)}</strong>
          </div>
          <div><label className="kayo-label">Payment Amount (ETB)</label><input type="number" step="0.01" min="0.01" max={payTarget?.outstandingAmount} required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="kayo-input" /></div>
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
            <button type="submit" className="kayo-btn-primary">Record Payment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
