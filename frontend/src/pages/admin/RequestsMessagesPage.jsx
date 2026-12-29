import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Send, MessageSquare } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import Modal from '../../components/Modal';
import { StatusBadge, LoadingSpinner, EmptyState } from '../../components/CommonUI';

export default function RequestsMessagesPage() {
  const { user } = useAuth();
  const { toast } = useSystem();
  const { formatDateTime } = useLanguage();
  const isAdmin = user?.role === 'ADMIN';

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [replyTextMap, setReplyTextMap] = useState({});
  const [form, setForm] = useState({ type: 'restock', subject: '', body: '', priority: 'normal' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/requests');
      setRequests(data.requests || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/requests', form);
      toast('Request sent to Admin.', 'success');
      setCreateOpen(false);
      setForm({ type: 'restock', subject: '', body: '', priority: 'normal' });
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const sendReply = async (id) => {
    const body = (replyTextMap[id] || '').trim();
    if (!body) return;
    try {
      await api.post(`/requests/${id}/messages`, { body });
      setReplyTextMap({ ...replyTextMap, [id]: '' });
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const updateStatus = async (id, status) => {
    try {
      await api.put(`/requests/${id}/status`, { status });
      toast(`Request marked ${status}.`, 'success');
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold">Requests & Messages</h1>
        {!isAdmin && (
          <button onClick={() => setCreateOpen(true)} className="kayo-btn-primary">
            <Plus className="w-4 h-4" /> New Request
          </button>
        )}
      </div>

      {loading ? <LoadingSpinner /> : requests.length === 0 ? (
        <div className="kayo-card"><EmptyState icon={MessageSquare} title="No requests or messages" /></div>
      ) : (
        <div className="space-y-4">
          {requests.map((r) => (
            <div key={r._id} className="kayo-card p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-base">{r.subject}</h3>
                  <p className="text-xs text-slate-500">
                    {r.createdByName} ({r.createdByRole}) · {r.type.replace('_', ' ')} · {formatDateTime(r.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.status} />
                  {isAdmin && (
                    <select
                      value={r.status}
                      onChange={(e) => updateStatus(r._id, e.target.value)}
                      className="kayo-input !w-auto !py-1 text-xs"
                    >
                      <option value="pending">Pending</option>
                      <option value="in_review">In Review</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  )}
                </div>
              </div>

              <p className="text-sm text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl">{r.body}</p>

              {(r.messages || []).length > 0 && (
                <div className="space-y-2 ps-4 border-s-2 border-blue-200 dark:border-blue-900">
                  {r.messages.map((m) => (
                    <div key={m._id} className="text-xs bg-white dark:bg-slate-950 border rounded-xl p-2.5">
                      <span className="font-bold text-kayo-blue dark:text-blue-400">{m.senderName} ({m.senderRole}):</span>{' '}
                      <span>{m.body}</span>
                      <span className="block text-[10px] text-slate-400 mt-0.5">{formatDateTime(m.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <input
                  value={replyTextMap[r._id] || ''}
                  onChange={(e) => setReplyTextMap({ ...replyTextMap, [r._id]: e.target.value })}
                  placeholder="Write a reply..."
                  className="kayo-input !py-2 text-xs"
                />
                <button onClick={() => sendReply(r._id)} className="kayo-btn-primary !py-2 !px-3 text-xs">
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Send Request to Admin">
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="kayo-label">Type</label>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="kayo-input">
                <option value="restock">Stock Replenishment</option>
                <option value="damaged_report">Damaged Product</option>
                <option value="stock_difference">Stock Difference</option>
                <option value="problem">Report Problem</option>
                <option value="question">Question</option>
                <option value="comment">Comment</option>
              </select>
            </div>
            <div>
              <label className="kayo-label">Priority</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="kayo-input">
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div><label className="kayo-label">Subject</label><input required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="kayo-input" /></div>
          <div><label className="kayo-label">Message</label><textarea required rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="kayo-input" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCreateOpen(false)} className="kayo-btn-secondary">Cancel</button><button type="submit" className="kayo-btn-primary">Send Request</button></div>
        </form>
      </Modal>
    </div>
  );
}
