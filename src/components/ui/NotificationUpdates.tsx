'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

export const NOTIFICATIONS_CHANGED = 'cpats:notifications-changed';

export function notifyNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}

const TrackRequestsUnreadContext = createContext<{ count: number; setCount: (count: number) => void }>({ count: 0, setCount: () => {} });

export function NotificationUpdatesProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  return <TrackRequestsUnreadContext.Provider value={{ count, setCount }}>{children}</TrackRequestsUnreadContext.Provider>;
}

export function useTrackRequestsUnread() {
  return useContext(TrackRequestsUnreadContext);
}

export function UnreadCountBadge({ count, className = '' }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span aria-hidden="true" className={`inline-flex min-h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold leading-none text-white ${className}`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

export function TrackRequestsUnreadBadge() {
  const { count } = useTrackRequestsUnread();
  if (count <= 0) return null;
  return <><UnreadCountBadge count={count} /><span className="sr-only">, {count} unread {count === 1 ? 'update' : 'updates'}</span></>;
}
