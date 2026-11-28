import { useEffect, useState } from 'react';
import { OfflineQueueItem } from '../types';

const CACHE_KEY = 'kpl_offline_snapshot_v1';
const QUEUE_KEY = 'kpl_offline_queue_v1';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function saveOfflineSnapshot(data: unknown): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), data }));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineSnapshot<T>(): { savedAt: string; data: T } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as { savedAt: string; data: T };
  } catch {
    return null;
  }
}

export function getOfflineQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineAction(
  kind: OfflineQueueItem['kind'],
  payload: Record<string, unknown>
): OfflineQueueItem[] {
  const current = getOfflineQueue();
  const next: OfflineQueueItem[] = [
    ...current,
    {
      id: `off-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      payload,
      queuedAt: new Date().toISOString(),
    },
  ];
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearOfflineQueue(): void {
  try {
    localStorage.removeItem(QUEUE_KEY);
  } catch {
    // Ignore
  }
}
