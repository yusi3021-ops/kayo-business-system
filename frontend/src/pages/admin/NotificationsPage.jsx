import React, { useState, useEffect, useCallback } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { LoadingSpinner, EmptyState } from '../../components/CommonUI';

export default function NotificationsPage() {
  const { toast, refreshUnread } = useSystem();
  const { formatDateTime } = useLanguage();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/notifications');
      setItems(data.notifications || []);
      refreshUnread();
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [toast, refreshUnread]);

  useEffect(() => { load(); }, [load]);

  const markRead = async (id) => {
    try {
      await api.put(`/notifications/${id}/read`);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold">Notifications</h1>
        <button onClick={() => markRead('all')} className="kayo-btn-secondary text-xs">
          <CheckCheck className="w-4 h-4" /> Mark All Read
        </button>
      </div>
      {loading ? <LoadingSpinner /> : items.length === 0 ? (
        <div className="kayo-card"><EmptyState icon={Bell} title="No notifications yet" /></div>
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <div
              key={n._id}
              onClick={() => !n.isRead && markRead(n._id)}
              className={`kayo-card p-4 cursor-pointer flex items-start justify-between gap-3 ${!n.isRead ? 'border-s-4 border-s-kayo-blue' : 'opacity-75'}`}
            >
              <div>
                <p className="font-bold text-sm">{n.title}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
                <p className="text-[11px] text-slate-400 mt-1">{formatDateTime(n.createdAt)}</p>
              </div>
              {!n.isRead && <span className="kayo-badge bg-blue-100 text-kayo-blue shrink-0">New</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
