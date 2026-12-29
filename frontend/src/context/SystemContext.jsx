import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api/client';
import { getPendingOfflineSales, removeOfflineSale, markOfflineSaleError } from '../utils/offlineQueue';
import { useAuth } from './AuthContext';

const SystemContext = createContext(null);

export function SystemProvider({ children }) {
  const { user, business } = useAuth();
  const [online, setOnline] = useState(navigator.onLine);
  const [pendingQueue, setPendingQueue] = useState(getPendingOfflineSales());
  const [syncing, setSyncing] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState([]);

  const toast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);

  const dismissToast = (id) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const refreshPendingQueue = useCallback(() => {
    setPendingQueue(getPendingOfflineSales());
  }, []);

  const refreshUnread = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await api.get('/notifications');
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore offline
    }
  }, [user]);

  const syncOfflineQueue = useCallback(async () => {
    const queue = getPendingOfflineSales();
    if (!user || !navigator.onLine || queue.length === 0 || syncing) return;
    setSyncing(true);
    try {
      const { data } = await api.post('/sales/sync-offline', { sales: queue });
      let synced = 0;
      let failed = 0;
      for (const r of data.results || []) {
        if (r.ok) {
          removeOfflineSale(r.idempotencyKey);
          synced += 1;
        } else {
          markOfflineSaleError(r.idempotencyKey, r.error);
          failed += 1;
        }
      }
      refreshPendingQueue();
      if (synced > 0) toast(`Synchronized ${synced} pending offline sale(s).`, 'success');
      if (failed > 0) toast(`${failed} pending sale(s) need review (stock/validation).`, 'warning');
    } catch {
      toast('Could not sync offline sales right now.', 'warning');
    } finally {
      setSyncing(false);
    }
  }, [user, syncing, refreshPendingQueue, toast]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      toast('Connection restored.', 'success');
      syncOfflineQueue();
    };
    const onOffline = () => {
      setOnline(false);
      toast('Offline mode active — new sales will queue as PENDING.', 'warning');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncOfflineQueue, toast]);

  useEffect(() => {
    if (business?.systemName) {
      document.title = business.systemName;
    }
  }, [business?.systemName]);

  useEffect(() => {
    refreshUnread();
    const timer = setInterval(refreshUnread, 45000);
    return () => clearInterval(timer);
  }, [refreshUnread]);

  return (
    <SystemContext.Provider
      value={{
        systemName: business?.systemName || 'Kayo Business System',
        online,
        pendingQueue,
        syncing,
        syncOfflineQueue,
        refreshPendingQueue,
        unreadCount,
        refreshUnread,
        toasts,
        toast,
        dismissToast,
      }}
    >
      {children}
    </SystemContext.Provider>
  );
}

export function useSystem() {
  return useContext(SystemContext);
}
