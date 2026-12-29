import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Shield, KeyRound, Pause, Play, Percent } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useSystem } from '../../context/SystemContext';
import Modal from '../../components/Modal';
import { StatusBadge, LoadingSpinner, EmptyState } from '../../components/CommonUI';

const CASHIER_PERM_KEYS = [
  'sales.create', 'sales.override_price', 'sales.apply_discount',
  'sales.history.view', 'sales.detail.view', 'sales.stats.view',
  'products.view', 'products.stock.view', 'products.bestsellers.view', 'products.sold_count.view',
  'commission.rate.view', 'commission.amount.view',
  'finance.daily_revenue.view', 'finance.daily_expense.view', 'finance.daily_profit.view',
  'expenses.create', 'expenses.view_own', 'requests.use',
];

const STOCK_PERM_KEYS = [
  'products.view', 'products.stock.view',
  'inventory.view', 'inventory.add_stock', 'inventory.purchase_history.view',
  'inventory.adjust', 'suppliers.view', 'requests.use',
];

export default function StaffManagementPage({ role = 'CASHIER' }) {
  const { toast } = useSystem();
  const isCashier = role === 'CASHIER';
  const permKeys = isCashier ? CASHIER_PERM_KEYS : STOCK_PERM_KEYS;

  const [users, setUsers] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [permTarget, setPermTarget] = useState(null);
  const [permDraft, setPermDraft] = useState({});
  const [pwTarget, setPwTarget] = useState(null);
  const [newPw, setNewPw] = useState('');
  const [rateTarget, setRateTarget] = useState(null);
  const [newRate, setNewRate] = useState('0');
  const [form, setForm] = useState({ fullName: '', username: '', phone: '', password: '', commissionRate: '0' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/users', { params: { role } });
      setUsers(data.users || []);
      setCatalog(data.permissionCatalog || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [role, toast]);

  useEffect(() => { load(); }, [load]);

  const catalogMap = new Map(catalog.map((p) => [p.key, p.description]));

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/users', { ...form, role });
      toast(`${isCashier ? 'Cashier' : 'Stock Manager'} created.`, 'success');
      setCreateOpen(false);
      setForm({ fullName: '', username: '', phone: '', password: '', commissionRate: '0' });
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const toggleStatus = async (u) => {
    const next = u.status === 'active' ? 'suspended' : 'active';
    try {
      await api.put(`/users/${u.id}`, { status: next });
      toast(`Account ${next}.`, 'success');
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const savePermissions = async () => {
    try {
      await api.put(`/users/${permTarget.id}/permissions`, { permissions: permDraft });
      toast('Permissions updated and enforced on backend.', 'success');
      setPermTarget(null);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/users/${pwTarget.id}/reset-password`, { newPassword: newPw });
      toast('Password reset successfully.', 'success');
      setPwTarget(null);
      setNewPw('');
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const updateRate = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/users/${rateTarget.id}`, { commissionRate: Number(newRate) });
      toast('Commission rate updated (historical sales unchanged).', 'success');
      setRateTarget(null);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">
            {isCashier ? 'Cashier Management' : 'Stock Manager Management (Optional)'}
          </h1>
          <p className="text-xs text-slate-500">
            {isCashier
              ? 'Manage cashier accounts, individual backend-enforced permissions, commission rates, and passwords.'
              : 'Optional role — the business works smoothly with or without Stock Managers.'}
          </p>
        </div>
        <button onClick={() => setCreateOpen(true)} className="kayo-btn-primary">
          <Plus className="w-4 h-4" /> Add {isCashier ? 'Cashier' : 'Stock Manager'}
        </button>
      </div>

      {loading ? <LoadingSpinner /> : users.length === 0 ? (
        <div className="kayo-card">
          <EmptyState
            title={`No ${isCashier ? 'cashiers' : 'stock managers'} yet`}
            description={isCashier ? 'Create your first cashier account to start processing POS sales.' : 'This role is optional — add accounts whenever you want to delegate inventory.'}
          />
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {users.map((u) => (
            <div key={u.id} className="kayo-card-hover p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-base">{u.fullName}</h3>
                  <p className="text-xs text-slate-500 font-mono">@{u.username}</p>
                  {u.phone && <p className="text-xs text-slate-400 mt-0.5">{u.phone}</p>}
                </div>
                <StatusBadge status={u.status} />
              </div>

              {isCashier && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-xs">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Commission Rate</span>
                  <button
                    onClick={() => { setRateTarget(u); setNewRate(String(u.commissionRate || 0)); }}
                    className="font-extrabold text-kayo-blue dark:text-blue-400 flex items-center gap-1 hover:underline"
                  >
                    <Percent className="w-3.5 h-3.5" /> {u.commissionRate || 0}%
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  onClick={() => { setPermTarget(u); setPermDraft({ ...u.permissions }); }}
                  className="kayo-btn-secondary !py-1.5 !px-3 text-xs flex-1"
                >
                  <Shield className="w-3.5 h-3.5" /> Permissions
                </button>
                <button
                  onClick={() => { setPwTarget(u); setNewPw(''); }}
                  className="kayo-btn-secondary !py-1.5 !px-3 text-xs"
                  title="Reset password"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => toggleStatus(u)}
                  className={`!py-1.5 !px-3 text-xs rounded-xl font-semibold flex items-center gap-1 ${
                    u.status === 'active'
                      ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                      : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                  }`}
                >
                  {u.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {u.status === 'active' ? 'Suspend' : 'Activate'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Staff Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={`Create ${isCashier ? 'Cashier' : 'Stock Manager'}`}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div><label className="kayo-label">Full Name</label><input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="kayo-input" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="kayo-label">Username (login)</label><input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="kayo-input" placeholder="e.g. cashier2" /></div>
            <div><label className="kayo-label">Phone</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="kayo-input" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="kayo-label">Initial Password</label><input type="password" minLength={6} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="kayo-input" /></div>
            {isCashier && (
              <div><label className="kayo-label">Commission Rate (%)</label><input type="number" step="0.1" min="0" max="100" value={form.commissionRate} onChange={(e) => setForm({ ...form, commissionRate: e.target.value })} className="kayo-input" /></div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Create Account</button>
          </div>
        </form>
      </Modal>

      {/* Permissions Modal */}
      <Modal open={Boolean(permTarget)} onClose={() => setPermTarget(null)} title={`Permissions — ${permTarget?.fullName || ''}`} maxWidth="max-w-xl">
        <p className="text-xs text-slate-500 mb-4">Every toggle is strictly enforced on the backend API immediately upon saving.</p>
        <div className="space-y-2 max-h-[55vh] overflow-y-auto pe-1">
          {permKeys.map((key) => (
            <label key={key} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
              <div>
                <p className="text-xs font-bold font-mono text-slate-800 dark:text-slate-100">{key}</p>
                <p className="text-[11px] text-slate-500">{catalogMap.get(key) || ''}</p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(permDraft[key])}
                onChange={(e) => setPermDraft({ ...permDraft, [key]: e.target.checked })}
                className="w-4 h-4 accent-kayo-blue"
              />
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2 pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
          <button onClick={() => setPermTarget(null)} className="kayo-btn-secondary">Cancel</button>
          <button onClick={savePermissions} className="kayo-btn-primary">Save Permissions</button>
        </div>
      </Modal>

      {/* Reset Password Modal */}
      <Modal open={Boolean(pwTarget)} onClose={() => setPwTarget(null)} title={`Reset Password — @${pwTarget?.username || ''}`}>
        <form onSubmit={resetPassword} className="space-y-4">
          <input type="password" minLength={6} required value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="New password (min 6 chars)" className="kayo-input" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPwTarget(null)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Reset Password</button>
          </div>
        </form>
      </Modal>

      {/* Commission Rate Modal */}
      <Modal open={Boolean(rateTarget)} onClose={() => setRateTarget(null)} title={`Commission Rate — ${rateTarget?.fullName || ''}`}>
        <form onSubmit={updateRate} className="space-y-4">
          <p className="text-xs text-slate-500">Applies ONLY to future sales. Historical commissions remain permanently frozen at the rate used when sold.</p>
          <input type="number" step="0.1" min="0" max="100" required value={newRate} onChange={(e) => setNewRate(e.target.value)} className="kayo-input" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRateTarget(null)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Update Rate</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
