import React, { useState, useEffect, useCallback } from 'react';
import { Wallet, Plus, CheckCircle2, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatETB } from '../../utils/format';
import Modal from '../../components/Modal';
import { StatusBadge, LoadingSpinner } from '../../components/CommonUI';

export default function CashRegisterPage() {
  const { user } = useAuth();
  const { toast } = useSystem();
  const { formatDate, formatDateTime } = useLanguage();
  const isAdmin = user?.role === 'ADMIN';

  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openModal, setOpenModal] = useState(false);
  const [openingCash, setOpeningCash] = useState('0');
  const [moveTarget, setMoveTarget] = useState(null);
  const [moveForm, setMoveForm] = useState({ type: 'deposit', amount: '', reason: '' });
  const [closeTarget, setCloseTarget] = useState(null);
  const [actualCash, setActualCash] = useState('');
  const [closingNotes, setClosingNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/cash-register/sessions');
      setSessions(data.sessions || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const handleOpen = async (e) => {
    e.preventDefault();
    try {
      await api.post('/cash-register/open', { openingCash: Number(openingCash) });
      toast('Cash register opened.', 'success');
      setOpenModal(false);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const handleMove = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/cash-register/${moveTarget._id}/movement`, moveForm);
      toast('Cash movement recorded.', 'success');
      setMoveTarget(null);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const handleClose = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/cash-register/${closeTarget._id}/close`, { actualCash: Number(actualCash), closingNotes });
      toast('Cash register closed.', 'success');
      setCloseTarget(null);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const approve = async (id) => {
    try {
      await api.put(`/cash-register/${id}/approve`, { status: 'approved' });
      toast('Closing approved.', 'success');
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Cash Register</h1>
          <p className="text-xs text-slate-500">Physical cash drawer reconciliation (bank transfers reconciled separately).</p>
        </div>
        <button onClick={() => setOpenModal(true)} className="kayo-btn-primary">
          <Plus className="w-4 h-4" /> Open Register
        </button>
      </div>

      {loading ? <LoadingSpinner /> : (
        <div className="grid md:grid-cols-2 gap-4">
          {sessions.map((s) => (
            <div key={s._id} className="kayo-card p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-bold flex items-center gap-2"><Wallet className="w-4 h-4 text-kayo-blue" />{s.cashierName}</p>
                  <p className="text-xs text-slate-500">{formatDate(s.businessDate)} · Opened {formatDateTime(s.openedAt)}</p>
                </div>
                <StatusBadge status={s.status} />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl">
                <div>Opening Cash: <strong>{formatETB(s.openingCash, false)}</strong></div>
                <div>Cash Sales: <strong className="text-emerald-600">+{formatETB(s.cashSales, false)}</strong></div>
                <div>Cash Expenses: <strong className="text-rose-600">-{formatETB(s.cashExpenses, false)}</strong></div>
                <div>Expected Cash: <strong className="text-kayo-blue dark:text-blue-400">{formatETB(s.expectedCash, false)}</strong></div>
                {s.actualCash !== null && (
                  <>
                    <div>Actual Counted: <strong>{formatETB(s.actualCash, false)}</strong></div>
                    <div>Difference: <strong className={s.difference === 0 ? 'text-emerald-600' : 'text-rose-600'}>{formatETB(s.difference, false)}</strong></div>
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {s.status === 'open' && (
                  <>
                    <button onClick={() => { setMoveTarget(s); setMoveForm({ type: 'deposit', amount: '', reason: '' }); }} className="kayo-btn-secondary !py-1.5 text-xs">
                      <ArrowDownCircle className="w-3.5 h-3.5 text-emerald-600" /> Deposit
                    </button>
                    <button onClick={() => { setMoveTarget(s); setMoveForm({ type: 'withdrawal', amount: '', reason: '' }); }} className="kayo-btn-secondary !py-1.5 text-xs">
                      <ArrowUpCircle className="w-3.5 h-3.5 text-rose-600" /> Withdraw
                    </button>
                    <button onClick={() => { setCloseTarget(s); setActualCash(String(s.expectedCash)); setClosingNotes(''); }} className="kayo-btn-primary !py-1.5 text-xs ms-auto">
                      Close Register
                    </button>
                  </>
                )}
                {isAdmin && s.status === 'closed_pending_approval' && (
                  <button onClick={() => approve(s._id)} className="kayo-btn-primary !py-1.5 text-xs ms-auto">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve Closing
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={openModal} onClose={() => setOpenModal(false)} title="Open Cash Register">
        <form onSubmit={handleOpen} className="space-y-4">
          <div><label className="kayo-label">Opening Cash Balance (ETB)</label><input type="number" step="0.01" min="0" required value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} className="kayo-input" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setOpenModal(false)} className="kayo-btn-secondary">Cancel</button><button type="submit" className="kayo-btn-primary">Open Session</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(moveTarget)} onClose={() => setMoveTarget(null)} title={`Cash ${moveForm.type === 'deposit' ? 'Deposit' : 'Withdrawal'}`}>
        <form onSubmit={handleMove} className="space-y-3">
          <div><label className="kayo-label">Amount (ETB)</label><input type="number" step="0.01" min="0.01" required value={moveForm.amount} onChange={(e) => setMoveForm({ ...moveForm, amount: e.target.value })} className="kayo-input" /></div>
          <div><label className="kayo-label">Reason</label><input required value={moveForm.reason} onChange={(e) => setMoveForm({ ...moveForm, reason: e.target.value })} className="kayo-input" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setMoveTarget(null)} className="kayo-btn-secondary">Cancel</button><button type="submit" className="kayo-btn-primary">Record</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(closeTarget)} onClose={() => setCloseTarget(null)} title="Close Cash Register">
        <form onSubmit={handleClose} className="space-y-3">
          <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-xs">Expected Cash: <strong>{formatETB(closeTarget?.expectedCash || 0)}</strong></div>
          <div><label className="kayo-label">Actual Counted Cash (ETB)</label><input type="number" step="0.01" min="0" required value={actualCash} onChange={(e) => setActualCash(e.target.value)} className="kayo-input" /></div>
          <div><label className="kayo-label">Notes</label><textarea rows={2} value={closingNotes} onChange={(e) => setClosingNotes(e.target.value)} className="kayo-input" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCloseTarget(null)} className="kayo-btn-secondary">Cancel</button><button type="submit" className="kayo-btn-primary">Close & Submit</button></div>
        </form>
      </Modal>
    </div>
  );
}
