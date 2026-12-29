/**
 * Offline Pending Sales Queue (safe idempotent sync).
 * Pending sales are clearly marked PENDING until the server validates stock and commits them.
 */
const QUEUE_KEY = 'kayo_offline_pending_sales';

export function getPendingOfflineSales() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineSale(draft) {
  const queue = getPendingOfflineSales();
  const idempotencyKey =
    draft.idempotencyKey || `off-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const entry = {
    ...draft,
    idempotencyKey,
    offlineCreatedAt: new Date().toISOString(),
    syncStatus: 'pending',
    lastError: null,
  };
  queue.push(entry);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  return entry;
}

export function removeOfflineSale(idempotencyKey) {
  const next = getPendingOfflineSales().filter((q) => q.idempotencyKey !== idempotencyKey);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  return next;
}

export function markOfflineSaleError(idempotencyKey, errorMsg) {
  const next = getPendingOfflineSales().map((q) =>
    q.idempotencyKey === idempotencyKey ? { ...q, syncStatus: 'error', lastError: errorMsg } : q
  );
  localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  return next;
}

export function clearOfflineQueue() {
  localStorage.removeItem(QUEUE_KEY);
}
