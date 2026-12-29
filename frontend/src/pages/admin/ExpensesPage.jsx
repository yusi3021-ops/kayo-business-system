import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Check, X, Receipt } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatETB } from '../../utils/format';
import Modal from '../../components/Modal';
import StatCard from '../../components/StatCard';
import { StatusBadge, LoadingSpinner } from '../../components/CommonUI';

export default function ExpensesPage() {
  const { user } = useAuth();
  const { toast } = useSystem();
  const { formatDateTime } = useLanguage();
  const isAdmin = user?.role === 'ADMIN';

  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [summary, setSummary] = useState({ approvedTotal: 0, pendingTotal: 0 });
  const [loading, setLoading] = useState(true);
  const [expOpen, setExpOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [receiptFile, setReceiptFile] = useState(null);
  const [form, setForm] = useState({ title: '', categoryId: '', amount: '', description: '', paymentMethod: 'cash' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, cRes] = await Promise.all([api.get('/expenses'), api.get('/expense-categories')]);
      setExpenses(eRes.data.expenses || []);
      setSummary(eRes.data.summary || { approvedTotal: 0, pendingTotal: 0 });
      setCategories(cRes.data.categories || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (receiptFile) fd.append('receipt', receiptFile);
      await api.post('/expenses', fd);
      toast(isAdmin ? 'Expense recorded.' : 'Expense submitted for Admin approval.', 'success');
      setExpOpen(false);
      setReceiptFile(null);
      setForm({ title: '', categoryId: categories[0]?._id || '', amount: '', description: '', paymentMethod: 'cash' });
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const addCategory = async (e) => {
    e.preventDefault();
    try {
      await api.post('/expense-categories', { name: newCatName });
      toast('Expense category created.', 'success');
      setNewCatName('');
      setCatOpen(false);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const review = async (id, status) => {
    try {
      await api.put(`/expenses/${id}/review`, { status });
      toast(`Expense ${status}.`, 'success');
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Expenditures</h1>
          <p className="text-xs text-slate-500">Operating expenses (separate from inventory stock purchases).</p>
        </div>
        <div className="flex gap-2">
          {isAdmin && (
            <button onClick={() => setCatOpen(true)} className="kayo-btn-secondary">
              <Plus className="w-4 h-4" /> Category
            </button>
          )}
          <button onClick={() => { setForm({ ...form, categoryId: categories[0]?._id || '' }); setExpOpen(true); }} className="kayo-btn-primary">
            <Plus className="w-4 h-4" /> Record Expense
          </button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <StatCard title="Approved Total" value={formatETB(summary.approvedTotal)} icon={Receipt} accent="rose" />
        <StatCard title="Pending Approval" value={formatETB(summary.pendingTotal)} icon={Receipt} accent="amber" />
      </div>

      <div className="kayo-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-start px-4 py-3">Title</th>
              <th className="text-start px-4 py-3">Category</th>
              <th className="text-end px-4 py-3">Amount</th>
              <th className="text-center px-4 py-3">Method</th>
              <th className="text-start px-4 py-3">Recorded By</th>
              <th className="text-center px-4 py-3">Status</th>
              {isAdmin && <th className="text-end px-4 py-3">Review</th>}
            </tr>
          </thead>
          <tbody>
            {expenses.map((e) => (
              <tr key={e._id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-4 py-3">
                  <p className="font-semibold">{e.title}</p>
                  {e.description && <p className="text-xs text-slate-500">{e.description}</p>}
                </td>
                <td className="px-4 py-3 text-xs">{e.categoryName}</td>
                <td className="px-4 py-3 text-end font-bold text-rose-600">{formatETB(e.amount, false)}</td>
                <td className="px-4 py-3 text-center text-xs uppercase">{e.paymentMethod.replace('_', ' ')}</td>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {e.recordedBy?.fullName}
                  <div>{formatDateTime(e.expenseDate)}</div>
                </td>
                <td className="px-4 py-3 text-center"><StatusBadge status={e.approvalStatus} /></td>
                {isAdmin && (
                  <td className="px-4 py-3 text-end space-x-1">
                    {e.approvalStatus === 'pending' && (
                      <>
                        <button onClick={() => review(e._id, 'approved')} className="kayo-btn-secondary !p-1.5 text-emerald-600"><Check className="w-4 h-4" /></button>
                        <button onClick={() => review(e._id, 'rejected')} className="kayo-btn-secondary !p-1.5 text-rose-600"><X className="w-4 h-4" /></button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={expOpen} onClose={() => setExpOpen(false)} title="Record Expenditure">
        <form onSubmit={handleSave} className="space-y-3">
          <div><label className="kayo-label">Title</label><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="kayo-input" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="kayo-label">Category</label>
              <select required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="kayo-input">
                {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
            </div>
            <div><label className="kayo-label">Amount (ETB)</label><input type="number" step="0.01" min="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="kayo-input" /></div>
          </div>
          <div>
            <label className="kayo-label">Payment Method</label>
            <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} className="kayo-input">
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="mobile_payment">Mobile Payment</option>
            </select>
          </div>
          <div><label className="kayo-label">Description</label><textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="kayo-input" /></div>
          <div><label className="kayo-label">Receipt Attachment (optional)</label><input type="file" accept="image/*,.pdf" onChange={(e) => setReceiptFile(e.target.files?.[0] || null)} className="kayo-input text-xs" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExpOpen(false)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Save Expense</button>
          </div>
        </form>
      </Modal>

      <Modal open={catOpen} onClose={() => setCatOpen(false)} title="Add Expense Category">
        <form onSubmit={addCategory} className="space-y-4">
          <input required value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="e.g. Security, Delivery" className="kayo-input" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCatOpen(false)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Add</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
