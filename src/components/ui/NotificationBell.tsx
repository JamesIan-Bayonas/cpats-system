'use client';

import { Bell, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import NotificationDetailDialog, { type NotificationItem } from './NotificationDetailDialog';
import { NOTIFICATIONS_CHANGED, notifyNotificationsChanged, UnreadCountBadge, useTrackRequestsUnread } from './NotificationUpdates';

async function markNotificationsRead(body: { notificationId: string } | { all: true }) {
  const response = await fetch('/api/notifications/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error('Unable to mark notifications as read.');
  notifyNotificationsChanged();
  return result.data.updated as number;
}

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [selection, setSelection] = useState<NotificationItem | null>(null);
  const [refreshError, setRefreshError] = useState(false);
  const [markAllError, setMarkAllError] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const { setCount: setTrackRequestsUnreadCount } = useTrackRequestsUnread();
  const selectedItem = selection && (items.find((item) => item.id === selection.id && item.readAt) ?? selection);

  useEffect(() => {
    let inFlight: AbortController | undefined;
    const loadNotifications = async () => {
      inFlight?.abort();
      const controller = new AbortController();
      inFlight = controller;
      try {
        const response = await fetch('/api/notifications?limit=5', { cache: 'no-store', signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error('Unable to load notifications.');
        if (controller.signal.aborted) return;
        setItems(result.data.notifications);
        setUnreadCount(result.data.unreadCount);
        setTrackRequestsUnreadCount(result.data.trackRequestsUnreadCount);
        setRefreshError(false);
      } catch {
        if (!controller.signal.aborted) setRefreshError(true);
      }
    };
    const initialTimer = window.setTimeout(loadNotifications, 0);
    const timer = window.setInterval(loadNotifications, 60_000);
    const onVisibility = () => { if (document.visibilityState === 'visible') loadNotifications(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(NOTIFICATIONS_CHANGED, loadNotifications);
    return () => {
      inFlight?.abort();
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(NOTIFICATIONS_CHANGED, loadNotifications);
    };
  }, [setTrackRequestsUnreadCount]);

  useEffect(() => {
    const closeOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, []);

  const markAllRead = async () => {
    setMarkingAll(true);
    setMarkAllError(false);
    try {
      await markNotificationsRead({ all: true });
    } catch {
      setMarkAllError(true);
    } finally {
      setMarkingAll(false);
    }
  };

  const openNotification = async (item: NotificationItem) => {
    setOpen(false);
    setSelection(item);
    setDetailError(null);
    try {
      if (!item.readAt && await markNotificationsRead({ notificationId: item.id })) {
        setSelection((current) => current === item ? { ...item, readAt: new Date().toISOString() } : current);
      }
    } catch {
      setDetailError('This notification opened, but it could not be marked as read. Check your connection and try again.');
    }
  };

  return (
    <>
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
      >
        <Bell className="h-4 w-4" />
        <UnreadCountBadge count={unreadCount ?? 0} className="absolute -right-1.5 -top-1.5" />
      </button>

      {open && (
        <section className="fixed inset-x-3 top-[4.5rem] z-50 max-h-[calc(100dvh-6rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96" aria-label="Recent notifications">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Notifications</h2>
              <p className="text-[11px] text-slate-500">{unreadCount === null ? (refreshError ? 'Count unavailable' : 'Loading notifications…') : unreadCount ? `${unreadCount} unread` : 'You are all caught up'}</p>
            </div>
            {!!unreadCount && <button onClick={markAllRead} disabled={markingAll} className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 disabled:opacity-50"><CheckCheck className="h-3.5 w-3.5" /> Mark all read</button>}
          </div>
          {refreshError && <p role="status" className="px-4 py-2 text-xs text-amber-900">Notifications could not be refreshed. Any displayed counts are from the last successful refresh.</p>}
          {markAllError && <p role="status" className="px-4 py-2 text-xs text-amber-900">Marking all notifications as read could not be confirmed. Try again.</p>}
          <div className="max-h-[55dvh] overflow-y-auto">
            {items.length === 0 ? (
              unreadCount !== null && <p className="px-4 py-8 text-center text-xs text-slate-500">No workflow notifications yet.</p>
            ) : items.map((item) => (
              <article key={item.id} className={`flex items-start border-b border-slate-100 px-3 py-2 ${item.readAt ? '' : 'bg-emerald-50/60'}`}>
                <button type="button" onClick={() => openNotification(item)} className="min-w-0 flex-1 rounded-lg px-1 py-1 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600" aria-label={`View details for ${item.title}`}>
                  <div className="flex gap-2">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.readAt ? 'bg-slate-200' : 'bg-emerald-600'}`} />
                    <div className="min-w-0">
                      <p className="break-words text-xs font-bold text-slate-800">{item.title}</p>
                      <p className="mt-1 break-words text-[11px] leading-4 text-slate-500">{item.message}</p>
                      <time className="mt-1 block text-[10px] text-slate-400">{new Date(item.createdAt).toLocaleString()}</time>
                    </div>
                  </div>
                </button>
              </article>
            ))}
          </div>
          <Link href="/dashboard/notifications" onClick={() => setOpen(false)} className="block px-4 py-3 text-center text-xs font-bold text-emerald-700 hover:bg-emerald-50">View all and manage email</Link>
        </section>
      )}
    </div>
    {selectedItem && (
      <NotificationDetailDialog
        item={selectedItem}
        readError={detailError}
        onClose={() => { setSelection(null); setDetailError(null); }}
      />
    )}
    </>
  );
}
