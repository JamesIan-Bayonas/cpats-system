'use client';

import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ArrowLeft, ArrowRight, Banknote, Check, Copy, CreditCard, FileText, Package, Pencil, Shield, ShoppingCart, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, CircleX, Clock3, ClipboardList, FilePlus2, X } from 'lucide-react';
import { requesterPrimaryClass } from '@/components/requesting/RequesterUI';
import { WaitingTime } from '@/components/ui/QueueFilters';
import { matchesQueueFilters, submittedDay } from '@/shared/queue-insights';
import Link from 'next/link';
import { Role, PRStatus } from '@prisma/client';
import { AuthUser } from '@/shared/session';
import { describeItem, summarizeItems } from '@/shared/requisition-item-presentation';
import { matchesRequest, orderRequests, requestReferences, requestSorts, type RequestSort } from './request-list';
import { RequestAuditTimeline } from '@/components/requesting/RequestAuditTimeline';
import styles from '@/components/requesting/request-track.module.css';

// Tracking-only presentation: selections and actions share the institutional accent.
const trackingRecordActionClass = 'inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold leading-5 text-emerald-900 transition hover:border-emerald-700 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700';

// ─── Type Definitions ─────────────────────────────────────────────────────────
interface AuditLogNode {
  id?: string;
  createdAt: string;
  previousState: PRStatus | null;
  newState: PRStatus;
  remarks: string | null;
  actor: {
    email: string;
    role: Role;
  };
}

interface DepartmentPRNode {
  id: string;
  justification: string;
  itemsPayload?: unknown;
  adminProofFilePath?: string | null;
  isDirectPoBypass?: boolean;
  status: PRStatus;
  createdAt: string;
  updatedAt: string;
  department: {
    code: string;
    name: string;
  };
  auditLogs?: AuditLogNode[];
}

// src/app/dashboard/pr/track/page.tsx

function mapStatusToBadge(status: PRStatus): {
  label: string;
  badgeClass: string;
  dotClass: string;
  rowAccent: string;
} {
  switch (status) {
    case PRStatus.Draft:
      return {
        label: 'Draft',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        dotClass: 'bg-slate-400',
        rowAccent: '',
      };
    case PRStatus.Pending_Business_Approval:
      return {
        label: 'Waiting for budget check',
        badgeClass: 'bg-indigo-50 text-indigo-900 border-indigo-100',
        dotClass: 'bg-emerald-700',
        rowAccent: '',
      };
    case PRStatus.Pending_Admin_Approval:
      return {
        label: 'Waiting for executive sign-off',
        badgeClass: 'bg-indigo-50 text-indigo-900 border-indigo-100',
        dotClass: 'bg-emerald-700',
        rowAccent: '',
      };
    case PRStatus.Approved_Awaiting_PO:
      return {
        label: 'Waiting for purchase order',
        badgeClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
        dotClass: 'bg-emerald-700',
        rowAccent: '',
      };
    case PRStatus.Awaiting_Check_Issuance:
      return {
        label: 'Waiting for financial clearance',
        badgeClass: 'bg-indigo-50 text-indigo-900 border-indigo-100',
        dotClass: 'bg-emerald-700',
        rowAccent: '',
      };
    case PRStatus.Ready_for_Purchase:
      return {
        label: 'Ready to purchase',
        badgeClass: 'bg-indigo-50 text-indigo-900 border-indigo-100',
        dotClass: 'bg-emerald-700',
        rowAccent: '',
      };
    case PRStatus.Received_and_Closed:
      return {
        label: 'Received & closed',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        dotClass: 'bg-emerald-600',
        rowAccent: '',
      };
    case PRStatus.Pending_Business_Revision:
      return {
        label: 'Business revision in progress',
        badgeClass: 'bg-sky-50 text-sky-900 border-sky-200',
        dotClass: 'bg-sky-700',
        rowAccent: '',
      };
    case PRStatus.Returned_for_Correction:
      return {
        label: 'Returned for correction',
        badgeClass: 'bg-amber-50/50 text-amber-900 border-amber-200/70',
        dotClass: 'bg-amber-700',
        rowAccent: '',
      };
    case PRStatus.Declined:
      return {
        label: 'Declined',
        badgeClass: 'bg-rose-50/40 text-rose-900 border-rose-200/70',
        dotClass: 'bg-rose-700',
        rowAccent: '',
      };
    default:
      return {
        label: String(status).replace(/_/g, ' '),
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        dotClass: 'bg-slate-400',
        rowAccent: '',
      };
  }
}

// ─── Procurement Stage Progress Tracker ───────────────────────────────────────
const STAGE_ORDER: PRStatus[] = [
  PRStatus.Draft,
  PRStatus.Pending_Business_Approval,
  PRStatus.Pending_Admin_Approval,
  PRStatus.Approved_Awaiting_PO,
  PRStatus.Awaiting_Check_Issuance,
  PRStatus.Ready_for_Purchase,
  PRStatus.Received_and_Closed,
];

const APPROVED_STATES: PRStatus[] = [PRStatus.Approved_Awaiting_PO, PRStatus.Awaiting_Check_Issuance, PRStatus.Ready_for_Purchase, PRStatus.Received_and_Closed];

const REQUEST_TABS = [
  { id: 'ALL', label: 'All requests' },
  { id: 'ACTION_REQUIRED', label: 'Needs your action' },
  { id: 'IN_PROGRESS', label: 'In progress' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'DECLINED', label: 'Declined' },
  { id: 'CLOSED', label: 'Received & closed' },
] as const;

type RequestTab = typeof REQUEST_TABS[number]['id'];
type FiledRange = 'any' | 'today' | 'week' | 'month' | 'custom';

const REQUESTS_PER_PAGE = 10;
const FILED_DATE_FORMAT = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric',
});

const REQUEST_TAB_BY_STATUS: Record<PRStatus, Exclude<RequestTab, 'ALL'>> = {
  [PRStatus.Draft]: 'IN_PROGRESS',
  [PRStatus.Pending_Business_Approval]: 'IN_PROGRESS',
  [PRStatus.Pending_Admin_Approval]: 'IN_PROGRESS',
  [PRStatus.Pending_Business_Revision]: 'IN_PROGRESS',
  [PRStatus.Returned_for_Correction]: 'ACTION_REQUIRED',
  [PRStatus.Approved_Awaiting_PO]: 'APPROVED',
  [PRStatus.Awaiting_Check_Issuance]: 'APPROVED',
  [PRStatus.Ready_for_Purchase]: 'APPROVED',
  [PRStatus.Declined]: 'DECLINED',
  [PRStatus.Received_and_Closed]: 'CLOSED',
};

function filedBounds(range: FiledRange, start: string, end: string) {
  if (range === 'custom') return { from: start, to: end };
  if (range === 'any') return { from: '', to: '' };
  const today = submittedDay(new Date().toISOString());
  const firstDay = new Date(today + 'T00:00:00Z');
  const daysBack = range === 'week' ? 6 : range === 'month' ? 29 : 0;
  firstDay.setUTCDate(firstDay.getUTCDate() - daysBack);
  return { from: firstDay.toISOString().slice(0, 10), to: today };
}

function StatusIcon({ status }: { status: PRStatus }) {
  const Icon = status === PRStatus.Returned_for_Correction ? CircleAlert : status === PRStatus.Declined ? CircleX : APPROVED_STATES.includes(status) ? CheckCircle2 : Clock3;
  return <Icon className="size-4 shrink-0" aria-hidden="true" />;
}

function getStageIndex(status: PRStatus): number {
  const idx = STAGE_ORDER.indexOf(status === PRStatus.Pending_Business_Revision ? PRStatus.Pending_Business_Approval : status);
  return idx === -1 ? 0 : idx;
}

// ─── Loading Skeleton ─────────────────────────────────────────────────────────
function LoadingLedger() {
  return (
    <div className="min-h-[60dvh] flex flex-col items-center justify-center space-y-4 font-sans">
      <div
        className="w-10 h-10 rounded-full border-[3px] border-[#064E3B] border-t-transparent animate-spin"
        role="status"
        aria-label="Loading"
      />
      <div className="text-center space-y-1">
        <p className="text-sm font-semibold text-[#064E3B] tracking-normal">
          DMC College Foundation, Inc.
        </p>
        <p className="text-sm text-slate-500 font-medium">
          Loading Department Requisition Ledger…
        </p>
      </div>
    </div>
  );
}

// ─── Access Denied State ──────────────────────────────────────────────────────
function AccessDenied() {
  return (
    <div className="min-h-[60dvh] flex items-center justify-center p-4 font-sans">
      <div className="max-w-sm w-full bg-white border border-rose-200 rounded-2xl shadow-sm p-6 text-center space-y-4">
        <div className="w-14 h-14 rounded-full bg-rose-50 border border-rose-100 flex items-center justify-center mx-auto">
          <span className="text-rose-600 text-xl font-semibold">✕</span>
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900 mb-1">Access Restricted</h2>
          <p className="text-sm text-slate-500 leading-relaxed">
            This ledger is exclusively authorized for Requesting Office personnel under the CPATS institutional pipeline.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#047857] hover:text-[#064E3B] transition"
        >
          ← Return to Dashboard
        </Link>
      </div>
    </div>
  );
}

// ─── Audit Timeline inside Modal ──────────────────────────────────────────────
function StageProgressBar({ status }: { status: PRStatus }) {
  const currentIdx = getStageIndex(status);
  const stages = [
    { label: 'Draft', Icon: Pencil },
    { label: status === PRStatus.Pending_Business_Revision ? 'Business revision' : 'Business review', Icon: Banknote },
    { label: 'Admin review', Icon: Shield },
    { label: 'PO preparation', Icon: FileText },
    { label: 'Financial clearance', Icon: CreditCard },
    { label: 'Purchase', Icon: ShoppingCart },
    { label: 'Received', Icon: Package },
  ];
  return (
    <ol className={styles.progress} aria-label="Request progress">
      {stages.map(({ label, Icon }, index) => {
        const current = index === currentIdx;
        const done = index < currentIdx || status === PRStatus.Received_and_Closed;
        return (
          <li key={label} aria-current={current ? 'step' : undefined} data-done={done}>
            <span className={styles.progressIcon}><Icon className="size-5" aria-hidden="true" /></span>
            <span className={styles.progressLabel}>
              <strong>{label}</strong>
              <span>{done ? 'Done' : current ? 'Current' : 'Upcoming'}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function RequestItemDetails({ payload }: { payload: unknown }) {
  let entries: unknown = payload;
  if (typeof payload === 'string') {
    try { entries = JSON.parse(payload); } catch { entries = null; }
  }
  const items = Array.isArray(entries) ? entries.filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object') : [];
  return (
    <section aria-labelledby="requested-items-title" className={styles.items}>
      <h2 id="requested-items-title">Requested items</h2>
      {items.length === 0 ? (
        <p className="text-sm text-slate-600">An itemized list is not available for this record.</p>
      ) : (
        <ol className="divide-y divide-slate-200">
          {items.map((item, index) => {
            const name = typeof item.itemName === 'string' ? item.itemName
              : typeof item.name === 'string' ? item.name : 'Requested item';
            const quantity = item.quantity ?? item.qty;
            const { category, savedName, structured, shortName, specifications } = describeItem(name, item.details);
            const specification = structured ? specifications : typeof item.specifications === 'string' ? item.specifications
              : typeof item.specs === 'string' ? item.specs : undefined;
            const description = structured ? shortName : category && savedName.startsWith(category)
              ? savedName.slice(category.length).replace(/^\s+[-—]\s+/, '') || savedName
              : savedName;
            return (
              <li key={index}>
                <div className={styles.itemHeading}>
                  <h3>{index + 1}. {description}</h3>
                  <span>Quantity {typeof quantity === 'number' || typeof quantity === 'string' ? quantity : 'not recorded'}</span>
                </div>
                {(category || typeof item.category === 'string') && <p className="text-xs text-slate-600">{category ?? String(item.category)}</p>}
                {specification && specification !== description && <p className="whitespace-pre-wrap">{specification}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}


// ─── Inline Detail / Audit Reader ─────────────────────────────────────────────
function InspectionPanel({
  node,
  onBack,
  highlightedLogId,
  missingEvent,
}: {
  node: DepartmentPRNode;
  onBack: () => void;
  highlightedLogId?: string | null;
  missingEvent: boolean;
}) {
  const badge = mapStatusToBadge(node.status);
  const isReturned = node.status === PRStatus.Returned_for_Correction;
  const isDeclined = node.status === PRStatus.Declined;
  const itemTitle = summarizeItems(node.itemsPayload).title;
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copyReference() {
    try {
      await navigator.clipboard.writeText(node.id);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  // The queue is newest first. An older notification must never replace the current decision.
  const feedbackLog = node.auditLogs?.find(log => log.newState === node.status);
  const adminFeedback = feedbackLog?.previousState === PRStatus.Pending_Business_Revision && isReturned
    ? node.auditLogs?.find(log => log.newState === PRStatus.Pending_Business_Revision && log.actor.role === Role.Admin_Office)
    : undefined;
  const paused = isReturned || isDeclined;

  const [storageError, setStorageError] = useState(false);

  function rememberSource(event: React.MouseEvent<HTMLAnchorElement>) {
    try {
      sessionStorage.setItem('cpats:request-template-navigation', (isReturned ? 'return:' : 'decline:') + node.id);
    } catch {
      event.preventDefault();
      setStorageError(true);
    }
  }

  function jumpToRequest() {
    const target = document.getElementById(paused ? 'request-decision' : 'inspection-title');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }

  return (
    <section aria-labelledby="inspection-title" className={styles.inspection}>
      <div className={styles.inspectionHead}>
        <button type="button" onClick={onBack} className={trackingRecordActionClass} data-inspection-back>
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          Back to requests
        </button>
        <h1 id="inspection-title" tabIndex={-1}>{itemTitle}</h1>
        <span data-request-status="true" className={'inline-flex max-w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ' + badge.badgeClass}>
          <StatusIcon status={node.status} />
          {badge.label}
        </span>
      </div>

      {missingEvent && <p role="status" className={styles.eventNotice}>The linked history entry is unavailable. Showing the current request.</p>}

      {node.status === PRStatus.Pending_Business_Revision && <p role="status" className={styles.eventNotice}>
        Business Office is reviewing Admin feedback. No correction is needed from you yet.
      </p>}
      {paused ? (
        <section id="request-decision" aria-labelledby="decision-title" tabIndex={-1}
          className={styles.decision} data-declined={isDeclined}>
          <div>
            <h2 id="decision-title">{isReturned ? 'Changes requested' : 'Decline notice'}</h2>
            {adminFeedback && <>
              <h3>Original Admin Office feedback</h3>
              <time dateTime={adminFeedback.createdAt}>{new Date(adminFeedback.createdAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}</time>
              <p className={styles.feedback}>{adminFeedback.remarks?.replace(/^Admin Execution Node .*?Reason: /, '')}</p>
              <h3>Business Office instructions</h3>
            </>}
            {feedbackLog && <p className={styles.issuer}>
              <strong>{feedbackLog.actor.role.replace(/_/g, ' ')}</strong>
              <time dateTime={feedbackLog.createdAt}>{new Date(feedbackLog.createdAt).toLocaleString('en-PH', {
                timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
              })}</time>
            </p>}
            <p className={styles.feedback}>{feedbackLog?.remarks?.trim() ? feedbackLog.remarks : 'No specific decision note was provided.'}</p>
          </div>
          <div className={styles.nextStep}>
            <p>{isReturned
              ? 'Correct this request and resubmit it to the Business Office.'
              : 'This decision is final. You can reuse the details in a separate request.'}</p>
            {storageError && <p role="alert">Allow session storage in your browser and try again to open the prefilled form.</p>}
            {isReturned ? (
              <Link href={`/dashboard/pr/new?returnId=${encodeURIComponent(node.id)}`} onClick={rememberSource} className={requesterPrimaryClass}>
                <Pencil size={16} aria-hidden="true" /> Modify returned request
              </Link>
            ) : (
              <Link href={`/dashboard/pr/new?declineId=${encodeURIComponent(node.id)}`} onClick={rememberSource} className={requesterPrimaryClass}>
                <FilePlus2 size={16} aria-hidden="true" /> Start new request using these details
              </Link>
            )}
          </div>
        </section>
      ) : <StageProgressBar status={node.status} />}

      <div className={styles.inspectionBody}>
        <div className={styles.inspectionCard}>
          <div className={styles.requestMeta}>
            <h2>Request details</h2>
            <span>Filed <time dateTime={node.createdAt}>{FILED_DATE_FORMAT.format(new Date(node.createdAt))}</time></span>
          </div>
          <section aria-labelledby="request-reason-title">
            <h2 id="request-reason-title" className="font-semibold text-slate-950">Reason for the request</h2>
            <p className="mt-1 whitespace-pre-wrap">{node.justification}</p>
          </section>
          <RequestItemDetails payload={node.itemsPayload} />
          {node.isDirectPoBypass && <p className={styles.eventNotice}>Fast-track request</p>}
          {node.adminProofFilePath && (
            <section className="border-t border-slate-200 pt-3">
              <h2 className="font-semibold">Approval document</h2>
              <a href={node.adminProofFilePath} target="_blank" rel="noreferrer" className="inline-flex items-center font-semibold text-emerald-800 underline underline-offset-4">
                View attached document<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </section>
          )}
          <div className={styles.reference}>
            <div><h2>Request reference</h2><code>{node.id}</code></div>
            <button type="button" onClick={copyReference} className={trackingRecordActionClass}>
              <Copy className="size-4 shrink-0" aria-hidden="true" /> Copy request reference
            </button>
            <p role="status">{copyState === 'copied' ? 'Reference copied.' : copyState === 'failed' ? 'Select and copy the reference above.' : ''}</p>
          </div>
        </div>

        <section aria-labelledby="request-history-title" className={styles.inspectionCard}>
          <h2 id="request-history-title" className="font-semibold text-slate-950">History</h2>
          <RequestAuditTimeline logs={node.auditLogs || []} highlightedLogId={highlightedLogId} statusBadge={mapStatusToBadge}
            linkedAction={<button type="button" className={styles.eventJump} onClick={jumpToRequest}>
              {paused ? 'Go to current decision' : 'Go to request details'}
            </button>} />
        </section>
      </div>
    </section>
  );
}

// ─── Mobile Requisition Status Card ───────────────────────────────────────────
type InspectRequest = (request: DepartmentPRNode, trigger: HTMLButtonElement) => void;

function RequestListItem({ item, reference, mobile = false }: {
  item: ReturnType<typeof summarizeItems>;
  reference: string;
  mobile?: boolean;
}) {
  const Title = mobile ? 'h2' : 'p';
  return (
    <div className={styles.itemIdentity}>
      <Title title={item.savedName}>{item.title}</Title>
      <p><span>{reference}</span>{item.category && ' · ' + item.category}</p>
    </div>
  );
}

function RequestDetailsButton({ request, title, onInspect }: {
  request: DepartmentPRNode;
  title: string;
  onInspect: InspectRequest;
}) {
  const action = request.status === PRStatus.Returned_for_Correction ? 'View requested changes'
    : request.status === PRStatus.Declined ? 'View decline notice' : 'View details';

  return (
    <button
      type="button"
      data-request-id={request.id}
      onClick={event => onInspect(request, event.currentTarget)}
      aria-label={action + ' for ' + title + ', reference ' + request.id}
      className={styles.inspectButton}
    >
      {action}<ArrowRight className="size-4 shrink-0" aria-hidden="true" />
    </button>
  );
}

function RequestStage({ status }: { status: PRStatus }) {
  const badge = mapStatusToBadge(status);
  return (
    <span className={'inline-flex max-w-full items-center gap-2 rounded-md border px-2 py-1 text-xs font-medium leading-5 ' + badge.badgeClass}
      data-request-status="true">
      <StatusIcon status={status} />
      {badge.label}
    </span>
  );
}

function MobileRequisitionCard({ req, reference, onInspect }: {
  req: DepartmentPRNode;
  reference: string;
  onInspect: InspectRequest;
}) {
  const item = summarizeItems(req.itemsPayload);
  const isReturned = req.status === PRStatus.Returned_for_Correction;
  const feedback = isReturned && req.auditLogs?.find(log => log.newState === req.status && log.remarks);
  return (
    <article data-action-needed={isReturned} className={styles.requestCard}>
      <RequestListItem item={item} reference={reference} mobile />
      <RequestStage status={req.status} />
      <div className={styles.cardDates}>
        <span>Updated <time dateTime={req.updatedAt}>{FILED_DATE_FORMAT.format(new Date(req.updatedAt))}</time></span>
        <span>Filed <time dateTime={req.createdAt}>{FILED_DATE_FORMAT.format(new Date(req.createdAt))}</time></span>
      </div>
      <div className={styles.cardAge}><WaitingTime record={req} /></div>
      {feedback && <p className={styles.returnNote}>
        <strong>{feedback.actor.role.replace(/_/g, ' ')}</strong> · {feedback.remarks}
      </p>}
      <RequestDetailsButton request={req} title={item.title} onInspect={onInspect} />
    </article>
  );
}

function SummaryStatsBar({ counts, active, onFilter }: {
  counts: Record<RequestTab, number>;
  active: RequestTab;
  onFilter: (filter: RequestTab) => void;
}) {
  return (
    <div role="group" aria-labelledby="request-status-heading" className={styles.stats}>
      <p id="request-status-heading" className="sr-only">Choose which requests to show</p>
      {REQUEST_TABS.map(({ id, label }) => (
        <button key={id} id={'request-tab-' + id} type="button" className={styles.stat}
          aria-pressed={active === id} onClick={() => onFilter(id)}>
          <span className={styles.statLabel}>
            <Check className={`size-3.5 shrink-0 ${styles.statCheck}`} aria-hidden="true" />
            {label}
          </span>
          <span className="tabular-nums">({counts[id]})</span>
        </button>
      ))}
    </div>
  );
}

interface EmptyStateProps {
  statusFilter: RequestTab;
  searchQuery: string;
  totalCount: number;
  onReset: () => void;
}

function RequisitionEmptyState({
  statusFilter,
  searchQuery,
  totalCount,
  onReset,
}: EmptyStateProps) {
  const isFiltered = totalCount > 0;

  const getFilteredMessage = () => {
    if (searchQuery) {
      return `No requisitions matched "${searchQuery}". Try checking your spelling or clearing search.`;
    }
    switch (statusFilter) {
      case 'ACTION_REQUIRED':
        return 'There are no requisitions currently returned for correction.';
      case 'DECLINED':
        return 'There are no declined requisitions to review.';
      case 'IN_PROGRESS':
        return 'There are no drafts or requests awaiting office review.';
      case 'APPROVED':
        return 'There are no approved requests awaiting purchasing or receiving.';
      case 'CLOSED':
        return 'No requisitions have been marked as completed and closed yet.';
      default:
        return 'No requisitions match the selected criteria.';
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl py-14 px-4 text-center shadow-sm">
      <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 mx-auto mb-3.5">
        <ClipboardList className="w-6 h-6 stroke-[1.75]" aria-hidden="true" />
      </div>

      <h3 className="text-sm font-semibold text-slate-800">
        {isFiltered ? 'No requests match these filters' : 'No purchase requests on file'}
      </h3>

      <p className="mx-auto mt-1 max-w-sm break-words text-sm leading-6 text-slate-600 [overflow-wrap:anywhere]">
        {isFiltered
          ? getFilteredMessage()
          : 'Your department has not submitted any purchase requests yet.'}
      </p>

      {!isFiltered ? (
        <Link
          href="/dashboard/pr/new"
          className="mt-4 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#047857] hover:text-[#064E3B] transition"
        >
          Submit your department&apos;s first request &rarr;
        </Link>
      ) : (
        <button
          type="button"
          onClick={onReset}
          className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-800 transition cursor-pointer"
        >
          Reset filters &amp; search
        </button>
      )}
    </div>
  );
}

// ─── Main Page Component ───────────────────────────────────────────────────────
export default function RequestTrackingPage() {
  const [attempt, setAttempt] = useState(0);
  const [sort, setSort] = useState<RequestSort>('updated');
  const [moreOpen, setMoreOpen] = useState(false);
  const [missingLink, setMissingLink] = useState(false);

  const [activeUser, setActiveUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const [requests, setRequests] = useState<DepartmentPRNode[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<RequestTab>('ALL');
  const [waitingFor, setWaitingFor] = useState<PRStatus | ''>('');
  const [filedRange, setFiledRange] = useState<FiledRange>('any');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  const [systemError, setSystemError] = useState<string | null>(null);
  const [submissionConfirmation, setSubmissionConfirmation] = useState<{ id: string; corrected: boolean } | null>(null);
  const [activeInspectionNode, setActiveInspectionNode] = useState<DepartmentPRNode | null>(null);
  const [missingEvent, setMissingEvent] = useState(false);
  const [highlightedLogId, setHighlightedLogId] = useState<string | null>(null);
  const recordsAreaRef = useRef<HTMLElement>(null);
  const referenceFor = useMemo(() => requestReferences(requests), [requests]);
  const origin = useRef<{ top: number; trigger: HTMLButtonElement } | null>(null);
  const restoreList = useRef(false);
  const confirmationRef = useRef<HTMLButtonElement>(null);

  const openInspection: InspectRequest = (request, trigger) => {
    origin.current = { top: window.scrollY, trigger };
    setHighlightedLogId(null);
    setActiveInspectionNode(request);
  };

  const closeInspection = () => {
    restoreList.current = true;
    setMissingEvent(false);
    setActiveInspectionNode(null);
    setHighlightedLogId(null);
  };

  // The list stays mounted. A resize can switch its visible trigger between card and row.
  useLayoutEffect(() => {
    if (activeInspectionNode || !restoreList.current) return;
    restoreList.current = false;
    const previous = origin.current;
    origin.current = null;
    const id = previous?.trigger.dataset.requestId;
    const trigger = id
      ? Array.from(recordsAreaRef.current?.querySelectorAll<HTMLButtonElement>('[data-request-id]') ?? [])
          .find(button => button.dataset.requestId === id && button.offsetHeight)
      : previous ? confirmationRef.current : null;
    const target = trigger ?? resultsHeadingRef.current;
    window.scrollTo({ top: previous?.top ?? 0, behavior: 'instant' });
    target?.focus({ preventScroll: true });
    if (target && previous) {
      const bounds = target.getBoundingClientRect();
      const header = document.querySelector('header.sticky')?.getBoundingClientRect().bottom ?? 0;
      if (bounds.top < header || bounds.bottom > window.innerHeight) target.scrollIntoView({ block: 'center' });
    }
  }, [activeInspectionNode]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const session = await fetch('/api/auth/me', { signal, cache: 'no-store' });
        if (session.status === 401 || session.status === 403) return;
        if (!session.ok) throw new Error();
        const identity = await session.json();
        if (!identity.success || !identity.data || signal.aborted) throw new Error();
        const user: AuthUser = identity.data;
        if (user.role !== Role.Requesting_Office) return;
        setActiveUser(user);
        const response = await fetch('/api/pr/queue', {
          method: 'POST', signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: user.role, departmentId: user.departmentId }),
        });
        if (response.status === 401 || response.status === 403) {
          setActiveUser(null);
          return;
        }
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!result.success || !Array.isArray(result.data)) throw new Error();
        if (signal.aborted) return;
        const departmentRequests: DepartmentPRNode[] = result.data;
        setRequests(departmentRequests);
        // Consume transient feedback only after the authorized records load.
        try {
          const message = sessionStorage.getItem('cpats:request-submitted');
          if (message) {
            sessionStorage.removeItem('cpats:request-submitted');
            const submitted: unknown = JSON.parse(message);
            if (submitted && typeof submitted === 'object' && 'id' in submitted && typeof submitted.id === 'string' && departmentRequests.some((record) => record.id === submitted.id)) {
              setSubmissionConfirmation({ id: submitted.id, corrected: 'corrected' in submitted && submitted.corrected === true });
            }
          }
        } catch {
          // Optional feedback must not prevent loading the request list.
        }
        const params = new URLSearchParams(window.location.search);
        const linkedRequest = departmentRequests.find((item) => item.id === params.get('prId'));
        if (linkedRequest) {
          const auditLogId = params.get('auditLogId');
          setActiveInspectionNode(linkedRequest);
          const matched = auditLogId && linkedRequest.auditLogs?.some(log => log.id === auditLogId);
          setHighlightedLogId(matched ? auditLogId : null);
          setMissingEvent(params.has('auditLogId') && !matched);
        } else if (params.has('prId')) setMissingLink(true);
      } catch {
        if (!signal.aborted) setSystemError('We could not load your department’s requests. Please try again.');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  useLayoutEffect(() => {
    if (!activeInspectionNode) return;
    const event = highlightedLogId && document.getElementById('audit-' + highlightedLogId);
    const target = event || recordsAreaRef.current;
    target?.scrollIntoView({ block: 'start', behavior: 'instant' });
    target?.querySelector<HTMLElement>(event ? 'summary' : '[data-inspection-back]')?.focus({ preventScroll: true });
  }, [activeInspectionNode, highlightedLogId]);

  if (loading) return <LoadingLedger />;
  if (systemError) return (
    <main className={styles.page}>
      <h1>Track requests</h1>
      <div role="alert" className={styles.loadError}>
        <p>{systemError}</p>
        <button type="button" className={trackingRecordActionClass} onClick={() => {
          setActiveUser(null);
          setLoading(true);
          setSystemError(null);
          setAttempt(value => value + 1);
        }}>Retry</button>
        {activeUser && <Link href="/dashboard/pr/new" className="underline">New request</Link>}
        <Link href="/dashboard" className="underline">Back to dashboard</Link>
      </div>
    </main>
  );
  if (!activeUser || activeUser.role !== Role.Requesting_Office) return <AccessDenied />;


  // ─── Filtered Records ────────────────────────────────────────────────────────
  const counts: Record<RequestTab, number> = {
    ALL: requests.length, ACTION_REQUIRED: 0, IN_PROGRESS: 0, APPROVED: 0, DECLINED: 0, CLOSED: 0,
  };
  for (const request of requests) counts[REQUEST_TAB_BY_STATUS[request.status]] += 1;
  const { from, to } = filedBounds(filedRange, startDate, endDate);
  const invalidDates = Boolean(from && to && to < from);
  const query = searchQuery.trim();
  const hasFilters = Boolean(query || statusFilter !== 'ALL' || waitingFor || filedRange !== 'any');
  const filteredRequests = orderRequests(requests.filter((req) => {
    if (statusFilter !== 'ALL' && REQUEST_TAB_BY_STATUS[req.status] !== statusFilter) return false;
    const { createdAt, status } = req;
    if (!matchesQueueFilters({ createdAt, status }, { from, to, department: '', status: waitingFor })) return false;
    return matchesRequest(req, query);
  }), sort);
  const extraFilters = [
    waitingFor && mapStatusToBadge(waitingFor).label,
    filedRange !== 'any' && (filedRange === 'custom'
      ? 'Filed ' + (from || 'any start') + ' – ' + (to || 'any end')
      : { today: 'Filed today', week: 'Filed in last 7 days', month: 'Filed in last 30 days' }[filedRange]),
  ].filter(Boolean);
  function focusStatus(tab: RequestTab) {
    const target = document.getElementById('request-tab-' + tab);
    (target?.offsetHeight ? target : document.getElementById('request-status-select'))?.focus();
  }
  const pageCount = Math.max(1, Math.ceil(filteredRequests.length / REQUESTS_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * REQUESTS_PER_PAGE;
  const visibleRequests = filteredRequests.slice(pageStart, pageStart + REQUESTS_PER_PAGE);

  function clearFilters(nextTab: RequestTab = 'ALL') {
    setSearchQuery('');
    setWaitingFor('');
    setFiledRange('any');
    setStartDate('');
    setEndDate('');
    setStatusFilter(nextTab);
    setPage(1);
  }

  function changePage(nextPage: number) {
    setPage(nextPage);
    resultsHeadingRef.current?.focus({ preventScroll: true });
    resultsHeadingRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  return (
    <>
      {/* Page-level canvas with institutional background */}
      <div className={`relative ${styles.canvas}`}>
        {/* DMC Crest Watermark */}

        <main className={`requester-workspace mx-auto font-sans antialiased text-slate-900 ${styles.page}`}>

          {!activeInspectionNode && (
            <>
          {/* ─── Page Header ────────────────────────────────────────────────── */}
          <header className={styles.trackHeader}>
            <div>
              <p>{activeUser.departmentName} ({activeUser.departmentCode})</p>
              <h1>Track requests</h1>
            </div>
            <div className={styles.headerActions}>
              {counts.ACTION_REQUIRED > 0 && <button type="button" className={styles.actionShortcut}
                onClick={() => { clearFilters('ACTION_REQUIRED'); focusStatus('ACTION_REQUIRED'); }}>
                <CircleAlert size={16} aria-hidden="true" /> Needs your action ({counts.ACTION_REQUIRED})
              </button>}
              <Link href="/dashboard/pr/new" className={requesterPrimaryClass}>
                <FilePlus2 className="size-4 shrink-0" aria-hidden="true" />New request
              </Link>
            </div>
          </header>
          {missingLink && <div role="status" className={styles.loadError}>
            <p>This linked request is unavailable. Showing your department’s requests.</p>
            <button type="button" className="underline" onClick={() => setMissingLink(false)}>Dismiss</button>
          </div>}
          {submissionConfirmation && (
            <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1"><p className="font-semibold">{submissionConfirmation.corrected ? 'Corrected request resubmitted' : 'Purchase request submitted'}</p><p className="mt-1 leading-6">Your request is now with the Business Office for review.</p><button type="button" className="mt-2 min-h-11 text-left font-semibold underline underline-offset-4" ref={confirmationRef} onClick={event => { const record = requests.find((request) => request.id === submissionConfirmation.id); if (record) openInspection(record, event.currentTarget); }}>View submitted request</button></div>
              <button type="button" aria-label="Dismiss submission confirmation" onClick={() => setSubmissionConfirmation(null)} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-emerald-100"><X className="size-4" aria-hidden="true" /></button>
            </div>
          )}

          <div className={styles.searchPanel}>
            <SummaryStatsBar counts={counts} active={statusFilter} onFilter={tab => {
              setStatusFilter(tab);
              setPage(1);
            }} />
            <div className={styles.filters}>
              <label className={styles.searchField}>Search requests
                <input type="search" value={searchQuery} placeholder="Item, request reference or reason"
                  onChange={event => { setSearchQuery(event.target.value); setPage(1); }} />
              </label>
              <label className={styles.mobileStatus}>Status
                <select id="request-status-select" value={statusFilter} onChange={event => {
                  setStatusFilter(event.target.value as RequestTab);
                  setPage(1);
                }}>
                  {REQUEST_TABS.map(({ id, label }) => <option key={id} value={id}>{label} ({counts[id]})</option>)}
                </select>
              </label>
              <label>Sort by
                <select value={sort} onChange={event => { setSort(event.target.value as RequestSort); setPage(1); }}>
                  {Object.entries(requestSorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <button type="button" className={styles.moreToggle} aria-expanded={moreOpen || invalidDates} disabled={invalidDates}
                aria-controls="request-filters" onClick={() => setMoreOpen(value => !value)}>
                {invalidDates ? 'Check dates' : moreOpen ? 'Hide filters' : 'More filters'}{extraFilters.length > 0 && ' (' + extraFilters.length + ')'}
              </button>
              <div id="request-filters" className={styles.extraFields} data-open={moreOpen || invalidDates}>
                <label>Current stage
                  <select value={waitingFor} onChange={event => { setWaitingFor(event.target.value as PRStatus | ''); setPage(1); }}>
                    <option value="">Any stage</option>
                    {Object.values(PRStatus).map(status => (
                      <option key={status} value={status}>{mapStatusToBadge(status).label}</option>
                    ))}
                  </select>
                </label>
                <label>Date filed
                  <select value={filedRange} onChange={event => { setFiledRange(event.target.value as FiledRange); setPage(1); }}>
                    <option value="any">Any time</option>
                    <option value="today">Today</option>
                    <option value="week">Last 7 days</option>
                    <option value="month">Last 30 days</option>
                    <option value="custom">Choose dates</option>
                  </select>
                </label>
                {filedRange === 'custom' && (
                  <div className={styles.dateFields}>
                    <label>
                      Start date
                      <input type="date" value={startDate}
                        onChange={event => { setStartDate(event.target.value); setPage(1); }} />
                    </label>
                    <label>
                      End date
                      <input type="date" value={endDate} aria-invalid={invalidDates}
                        aria-describedby={invalidDates ? 'filed-date-error' : undefined}
                        onChange={event => { setEndDate(event.target.value); setPage(1); }} />
                    </label>
                    {invalidDates && <p id="filed-date-error" role="alert" className="text-sm text-rose-800">End date must be on or after Start date.</p>}
                  </div>
                )}
              </div>
            </div>
            {hasFilters && <div className={styles.filterSummary}>
              <span>{[REQUEST_TABS.find(tab => tab.id === statusFilter)?.label, query && '“' + searchQuery.trim() + '”', ...extraFilters].filter(Boolean).join(' · ')}</span>
              <button type="button" onClick={() => { clearFilters(); focusStatus('ALL'); }}>Clear filters</button>
            </div>}
          </div>
            </>
          )}

          {/* ─── Records / Empty State ───────────────────────────────────────── */}
          <section ref={recordsAreaRef} className="scroll-mt-36" aria-label="Department procurement records">
          {activeInspectionNode && (
            <InspectionPanel node={activeInspectionNode} onBack={closeInspection} highlightedLogId={highlightedLogId} missingEvent={missingEvent} />
          )}
          <div className={activeInspectionNode ? 'hidden' : undefined}>
          {invalidDates ? null : filteredRequests.length === 0 ? (
            <RequisitionEmptyState
              statusFilter={statusFilter}
              searchQuery={searchQuery}
              totalCount={requests.length}
              onReset={() => {
                clearFilters();
                focusStatus('ALL');
              }}
            />
          ) : (
            <div className={styles.results}>
              <h2 ref={resultsHeadingRef} tabIndex={-1} className={styles.resultsHeading} aria-live="polite">
                {hasFilters ? filteredRequests.length + ' of ' + requests.length + ' requests' : requests.length + (requests.length === 1 ? ' request' : ' requests')}
                {pageCount > 1 && <span className="ml-2 text-xs font-normal text-slate-600">
                  {pageStart + 1}–{pageStart + visibleRequests.length} shown
                </span>}
              </h2>
              {/* ═══════════════════════════════════════════════════════════════ */}
              {/* Phone and tablet: stacked request cards                       */}
              {/* ═══════════════════════════════════════════════════════════════ */}
              <div className={`space-y-3 ${styles.cards}`}>
                {visibleRequests.map((req) => (
                  <MobileRequisitionCard
                    key={req.id}
                    req={req}
                    reference={referenceFor(req.id)}
                    onInspect={openInspection}
                  />
                ))}
              </div>

              {/* ═══════════════════════════════════════════════════════════════ */}
              {/* Desktop: request table when adequate width is available        */}
              {/* ═══════════════════════════════════════════════════════════════ */}
              <div className={styles.register}>
                <div className={`overflow-hidden rounded-xl border bg-white ${styles.registerPanel}`}>
                  <table className="w-full table-fixed border-collapse text-left">
                    <colgroup>
                      <col /><col style={{ width: '20%' }} />
                      <col style={{ width: '12%' }} /><col style={{ width: '12%' }} />
                      <col style={{ width: '13%' }} /><col className={styles.actionColumn} />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-slate-200">
                        <th scope="col">Item</th>
                        <th scope="col">Where it is now</th>
                        <th scope="col" aria-sort={sort === 'updated' ? 'descending' : undefined}>Last updated</th>
                        <th scope="col" aria-sort={sort === 'updated' ? undefined : sort === 'newest' ? 'descending' : 'ascending'}>Date filed</th>
                        <th scope="col">Waiting time</th>
                        <th scope="col">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleRequests.map((req) => {
                        const item = summarizeItems(req.itemsPayload);
                        const isReturned = req.status === PRStatus.Returned_for_Correction;
                        return (
                          <tr key={req.id} data-action-needed={isReturned} className="relative hover:bg-slate-50/60">
                            <td><RequestListItem item={item} reference={referenceFor(req.id)} /></td>
                            <td><RequestStage status={req.status} /></td>
                            <td><time dateTime={req.updatedAt} className="text-xs text-slate-600">{FILED_DATE_FORMAT.format(new Date(req.updatedAt))}</time></td>
                            <td>
                              <time dateTime={req.createdAt} className="text-xs text-slate-600">
                                {FILED_DATE_FORMAT.format(new Date(req.createdAt))}
                              </time>
                            </td>
                            <td className={styles.stageAge}><WaitingTime record={req} compact /></td>
                            <td>
                              <RequestDetailsButton request={req} title={item.title} onInspect={openInspection} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              {pageCount > 1 && (
                <nav className={styles.pagination} aria-label="Request pages">
                  <button type="button" className={trackingRecordActionClass} disabled={currentPage === 1}
                    onClick={() => changePage(currentPage - 1)}>
                    <ChevronLeft className="size-4" aria-hidden="true" /> Previous
                  </button>
                  <span className="text-sm">Page {currentPage} of {pageCount}</span>
                  <button type="button" className={trackingRecordActionClass} disabled={currentPage === pageCount}
                    onClick={() => changePage(currentPage + 1)}>
                    Next <ChevronRight className="size-4" aria-hidden="true" />
                  </button>
                </nav>
              )}
            </div>
          )}
          </div>
          </section>

          {/* ─── Page Footer ─────────────────────────────────────────────────── */}
          <footer className="pb-4 pt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-600 font-medium">
            <span>CPATS · Campus Procurement Automation &amp; Tracking System</span>
            <span>DMC College Foundation, Inc. · Dipolog</span>
          </footer>
        </main>
      </div>

    </>
  );
}
