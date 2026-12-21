'use client';

import { revisionLabel } from '../../shared/revision-label';

import { type ReactNode, useId, useState } from 'react';
import { PRStatus, Role } from '@prisma/client';
import { Banknote, ChevronRight, CreditCard, FileText, Package, Pencil, Shield } from 'lucide-react';

export interface RequestAuditEvent {
  id?: string;
  createdAt: string;
  previousState: PRStatus | null;
  newState: PRStatus;
  remarks: string | null;
  actor: { email: string; role: Role };
}

export function orderedRequestAuditEvents(logs: readonly RequestAuditEvent[], order: 'latest' | 'oldest') {
  const numbered = logs.map((log, index) => ({ log, number: logs.length - index }));
  return order === 'latest' ? numbered : numbered.reverse();
}

const officeIcons: Partial<Record<Role, typeof Pencil>> = {
  [Role.Requesting_Office]: Pencil,
  [Role.Business_Office]: Banknote,
  [Role.Admin_Office]: Shield,
  [Role.Purchasing_Office]: FileText,
  [Role.Receiving_Custodian]: Package,
};

const eventDateFormat = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

const eventFullDateFormat = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
});

export function RequestAuditTimeline({ logs, highlightedLogId, linkedAction, statusBadge }: {
  logs: readonly RequestAuditEvent[];
  highlightedLogId?: string | null;
  linkedAction?: ReactNode;
  statusBadge: (status: PRStatus) => { label: string; badgeClass: string; dotClass: string };
}) {
  const [order, setOrder] = useState<'latest' | 'oldest'>('latest');
  const controlId = useId();
  if (!logs.length) return <p className="py-2 text-sm italic text-slate-600">No decision entries have been logged yet for this requisition.</p>;
  const events = orderedRequestAuditEvents(logs, order);
  return <div className="min-w-0 space-y-3">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <p id={controlId + '-description'} role="status" className="text-xs text-emerald-900">{order === 'latest' ? 'Latest update first' : 'Earliest update first'}</p>
      <div className="min-w-0">
        <label htmlFor={controlId} className="sr-only">Show history</label>
        <select id={controlId} value={order} onChange={event => setOrder(event.target.value === 'oldest' ? 'oldest' : 'latest')} aria-describedby={`${controlId}-description`} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15">
          <option value="latest">Latest first</option><option value="oldest">Oldest first</option>
        </select>
      </div>
    </div>
    <ol aria-label={`Decision and progress history, ${order === 'latest' ? 'latest' : 'oldest'} first`} className="min-w-0 space-y-2 border-l-2 border-emerald-200 pl-3 sm:ml-4 sm:pl-7">
      {events.map(({ log, number }) => {
        const badgeInfo = statusBadge(log.newState);
        const label = events.length === 1 ? 'First and latest recorded event' : number === events.length ? 'Latest recorded event' : number === 1 ? 'First recorded event' : 'Recorded event';
        const role = log.actor.role;
        const Icon = log.newState === PRStatus.Awaiting_Check_Issuance ? CreditCard
          : officeIcons[role] ?? FileText;
        const latest = number === events.length;
        const highlighted = Boolean(log.id && log.id === highlightedLogId);
        return (
          <li key={log.id ?? number} id={log.id ? 'audit-' + log.id : undefined}
            className={'relative min-w-0 scroll-mt-36 rounded-lg ' + (highlighted ? 'ring-2 ring-emerald-500 ring-offset-2' : '')}>
            <span aria-hidden="true" className={'absolute -left-[46px] top-3 hidden size-8 place-items-center rounded-full sm:grid ' + (latest ? 'bg-emerald-800 text-white' : 'bg-emerald-50 text-emerald-900')}>
              <Icon className="size-4" />
            </span>
            <details open={highlighted || undefined} className="group rounded-lg border border-slate-200 bg-white">
              <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[minmax(7rem,auto)_minmax(0,1fr)_auto] [&::-webkit-details-marker]:hidden">
                <time dateTime={log.createdAt} className="text-xs text-slate-600">{eventDateFormat.format(new Date(log.createdAt))}</time>
                <span className="col-start-1 row-start-2 min-w-0 text-sm sm:col-start-2 sm:row-start-1">
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-slate-950">
                    {role.replace(/_/g, ' ')}
                    {latest && <span className="rounded-md bg-emerald-900 px-1.5 py-0.5 text-xs text-white">Latest</span>}
                  </span>
                  <span className="line-clamp-2 text-slate-700 [overflow-wrap:anywhere]">{log.remarks?.trim() || badgeInfo.label}</span>
                </span>
                <ChevronRight aria-hidden="true" className="col-start-2 row-span-2 row-start-1 size-4 text-slate-600 group-open:rotate-90 sm:col-start-3 sm:row-span-1" />
              </summary>
              <div className="space-y-2 border-t border-slate-100 px-3 py-2">
                {highlighted && linkedAction}
                <p className="text-xs font-semibold text-slate-600">Event {number} of {events.length} · {label}</p>
                <span className={'inline-flex max-w-full items-center gap-2 rounded-md border px-2 py-1 text-xs font-medium ' + badgeInfo.badgeClass}>
                  <span className={'size-1.5 shrink-0 rounded-full ' + badgeInfo.dotClass} />{revisionLabel(log) ?? badgeInfo.label}
                </span>
                <p className="break-all text-xs text-slate-600">{log.actor.email}</p>
                <time dateTime={log.createdAt} className="block text-xs text-slate-600">{eventFullDateFormat.format(new Date(log.createdAt))}</time>
                {log.remarks?.trim() && <p className="whitespace-pre-wrap text-sm text-slate-700 [overflow-wrap:anywhere]">{log.remarks}</p>}
              </div>
            </details>
          </li>
        );
      })}
    </ol>
  </div>;
}
