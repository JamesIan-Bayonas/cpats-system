// src/app/dashboard/po/release-check/page.tsx
// Enterprise UI overhaul for Business Office Financial Clearance.

'use client';

import { clearanceTarget } from '@/shared/clearance-read';
import { useUnsavedForm } from '@/components/ui/UnsavedChanges';
import { SubmissionFeedback } from '@/components/ui/SubmissionFeedback';
import { describeSubmissionIssue, SubmissionResponseError, type SubmissionIssue } from '@/shared/submission-feedback';
import { actionFeedback, submissionFeedbackError } from '@/components/ui/action-feedback';

import React, { useState, useEffect, useEffectEvent, useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Role, PRStatus, type PaymentType, type PurchaseMethod } from '@prisma/client';
import { AuthUser } from '@/shared/session';
import { PageShell, StageHeader, Card, ErrorBanner, SuccessBanner, BusinessEmptySelection, QueueTask } from '@/components/business/BusinessUI';
import { BusinessEvaluationWorkspace as ReviewWorkspace } from '@/components/business/BusinessEvaluationWorkspace';
import { BusinessClearanceForm } from '@/components/business/BusinessClearanceForm';
import { PurchaseOrderDocuments } from '@/components/purchasing/PurchaseOrderDocuments';
import { WaitingTime } from '@/components/ui/QueueFilters';
import { ReviewReference } from '@/components/ui/ReviewReference';
import { describeItem, summarizeItems } from '@/shared/requisition-item-presentation';
import { ONLINE_PURCHASE_STAGE_LABELS, type OnlinePurchaseStage } from '@/shared/online-purchase';

interface ZodSubErrors { _errors?: string[]; }
interface ZodFormErrors {
  poId?: ZodSubErrors;
  paymentType?: ZodSubErrors;
  checkNumber?: ZodSubErrors;
  items?: Record<string, unknown>;
}
interface PurchaseOrderSummary { id: string; poNumber: string; isCheckIssued: boolean; paymentType: PaymentType; purchaseMethod?: PurchaseMethod | null; onlinePurchase?: { stage: OnlinePurchaseStage; revision: number; updatedAt?: string } | null; }
interface BillingItemNode { itemName: string; quantity: number; unitPrice: number; }
interface AwaitingCheckPRNode {
  unreadVersion?: string | null;
  id: string;
  justification: string;
  status: PRStatus;
  createdAt: string;
  auditLogs?: import('@/shared/queue-insights').QueueTiming['auditLogs'];
  department: { code: string; name: string };
  purchaseOrders: PurchaseOrderSummary[];
  itemsPayload?: BillingItemNode[] | unknown;
}

function deriveItemSummaryTitle(itemsPayload: unknown): string {
  if (!itemsPayload || !Array.isArray(itemsPayload) || itemsPayload.length === 0) return 'Purchase Order Requisition';
  const items = itemsPayload as BillingItemNode[];
  const firstItemName = items[0]?.itemName?.trim() || 'Purchased Item';
  const firstItemQty = items[0]?.quantity || 1;
  if (items.length === 1) return `${firstItemName} (x${firstItemQty})`;
  return `${firstItemName} (x${firstItemQty}) +${items.length - 1} more item${items.length - 1 > 1 ? 's' : ''}`;
}

function clearanceItemSpecification(itemName: string) {
  const { category, savedName } = describeItem(itemName);
  const repeatedCategory = `${category} — ${category} - `;
  return category && savedName.startsWith(repeatedCategory)
    ? savedName.slice(category.length + 3)
    : savedName;
}

export default function ReleaseCheckPage() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeUser, setActiveUser] = useState<AuthUser | null>(null);
  const [userLoading, setUserLoading] = useState<boolean>(true);
  const [poId, setPoId] = useState<string>('');
  const [legacyPaymentType, setLegacyPaymentType] = useState<PaymentType>('CASH_CHECK');
  const [checkNumber, setCheckNumber] = useState<string>('');
  const [billingItems, setBillingItems] = useState<BillingItemNode[]>([]);
  const [physicalCheckSigned, setPhysicalCheckSigned] = useState<boolean>(false);
  const [ledgerLogged, setLedgerLogged] = useState<boolean>(false);
  const [checkQueue, setCheckQueue] = useState<AwaitingCheckPRNode[]>([]);
  const [queueLoading, setQueueLoading] = useState<boolean>(true);
  const [queueUnavailable, setQueueUnavailable] = useState(false);
  const [submissionIssue, setSubmissionIssue] = useState<SubmissionIssue | null>(null);
  const [systemError, setSystemError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<ZodFormErrors | null>(null);
  const [transactionSuccess, setTransactionSuccess] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ requestId: string; version: string } | null>(null);
  const [missingLink, setMissingLink] = useState(false);
  const notificationTargetHandled = useRef(false);
  const selectedTask = checkQueue.find((task) => task.purchaseOrders.some((po) => po.id === poId));
  const selectedPO = selectedTask?.purchaseOrders.find((po) => po.id === poId);
  const paymentType = selectedPO?.purchaseMethod ? selectedPO.paymentType : legacyPaymentType;
  const unpricedCredit = selectedPO?.purchaseMethod === 'SUPPLIER_CREDIT';
  const guard = useUnsavedForm(poId, { paymentType, checkNumber, billingItems, physicalCheckSigned, ledgerLogged }, { enabled: !userLoading && activeUser?.role === Role.Business_Office && !!poId, blocked: isPending && !!poId });

  // Only acknowledge an intentional selection after its matching detail has rendered.
  const acknowledgeSelection = useEffectEvent(() => {
    if (!opened || selectedTask?.id !== opened.requestId || selectedTask.unreadVersion !== opened.version || !selectedPO) return;
    const { requestId, version } = opened;
    void fetch('/api/po/release-check/read', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, version }),
    }).then(async response => {
      if (response.status === 409) {
        setReadError('This request changed. Refresh to see the latest clearance details.');
        return;
      }
      if (!response.ok || !(await response.json()).success) throw new Error();
      setCheckQueue(rows => rows.map(row => row.id === requestId && row.unreadVersion === version
        ? { ...row, unreadVersion: null } : row));
      window.dispatchEvent(new Event('cpats:clearance-refreshed'));
    }).catch(() => setReadError('Could not save viewed status. Select the request again to retry.'));
  });

  useEffect(() => {
    if (opened) acknowledgeSelection();
  }, [opened]);

  const syncCheckReleaseQueue = async (userRole: Role) => {
    try {
      const response = await fetch('/api/pr/queue', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: userRole, clearanceUnread: true }),
      });
      const resData = await response.json();
      if (response.ok) {
        setQueueUnavailable(false);
        setReadError(null);
        const awaitingTasks = (resData.data || []).filter((item: AwaitingCheckPRNode) => item.status === PRStatus.Awaiting_Check_Issuance);
        setCheckQueue(awaitingTasks);
        window.dispatchEvent(new Event('cpats:clearance-refreshed'));
        if (!notificationTargetHandled.current) {
          notificationTargetHandled.current = true;
          const targetId = new URLSearchParams(window.location.search).get('prId');
          if (targetId) {
            if (awaitingTasks.some((item: AwaitingCheckPRNode) => item.id === targetId)) handleTaskSelection(targetId, awaitingTasks);
            else {
              setMissingLink(true);
              const url = new URL(window.location.href);
              url.searchParams.delete('prId');
              url.searchParams.delete('auditLogId');
              window.history.replaceState(window.history.state, '', url);
            }
          }
        }
      }
      else setQueueUnavailable(true);
    } catch (err) {
      setQueueUnavailable(true);
      console.error('Queue sync failed:', err);
    } finally {
      setQueueLoading(false);
    }
  };

  const handlePriceChange = (index: number, newUnitPrice: number) => {
    const updated = [...billingItems];
    updated[index].unitPrice = Math.max(0, newUnitPrice);
    setBillingItems(updated);
  };

  const calculatedBilledTotal = billingItems.reduce((acc, item) => acc + (item.quantity * (item.unitPrice || 0)), 0);

  const handleFinancialClearanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSystemError(null); setSubmissionIssue(null); setValidationErrors(null); setTransactionSuccess(null);
    if (!activeUser || activeUser.role !== Role.Business_Office) {
      setSystemError('Access denied. Action restricted to Business Office profiles.'); return;
    }
    if (paymentType === 'CASH_CHECK' && (!physicalCheckSigned || !ledgerLogged)) {
      setSystemError('Both physical signatory checks and ledger entries must be verified before releasing the check.'); return;
    }

    startTransition(async () => {
      let committed = false;
      try {
        const payload = { poId, paymentType, ...(!unpricedCredit ? { items: billingItems } : {}), ...(paymentType === 'CASH_CHECK' ? { checkNumber } : {}) };
        const response = await fetch('/api/po/release-check', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        });
        const result = await response.json();
        if (!response.ok || result.success === false) {
          if (response.status === 422 && result.errors) { setValidationErrors(result.errors); throw new SubmissionResponseError(response.status, 'Please check the highlighted fields below.'); }
          throw new SubmissionResponseError(response.status, result.error || 'A transaction exception occurred while recording financial clearance.');
        }
        const successNotice = unpricedCredit
          ? 'Financial clearance granted under supplier credit. The PO has no recorded amount.'
          : paymentType === 'CREDIT_TERMS'
          ? `Financial clearance granted under Credit Terms. Total Billed: ₱${calculatedBilledTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`
          : `Financial clearance authorized. Check [${checkNumber}] assigned. Total Billed: ₱${calculatedBilledTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`;
        committed = true;
        guard.markClean();
        actionFeedback('Financial clearance recorded', successNotice);
        setTransactionSuccess(successNotice);
        setPoId(''); setLegacyPaymentType('CASH_CHECK'); setCheckNumber(''); setBillingItems([]); setPhysicalCheckSigned(false); setLedgerLogged(false);
        await syncCheckReleaseQueue(activeUser.role);
        router.refresh();
      } catch (err: unknown) {
        setSubmissionIssue({ ...describeSubmissionIssue(err, committed), reference: poId || undefined });
        if (!committed) submissionFeedbackError(err);
        else actionFeedback('Saved; refresh needed', 'Your action was recorded. Refresh the workspace to see the latest queue.', 'info');
        if (!committed) setSystemError((err as { message?: string }).message || 'Something went wrong. Please try again.');
      }
    });
  };

  const handleTaskSelection = (taskId: string, tasks: AwaitingCheckPRNode[] = checkQueue) => {
    const task = tasks.find((t) => t.id === taskId);
    if (task) {
      const unissuedPO = clearanceTarget(task.purchaseOrders);
      if (unissuedPO) {
        setMissingLink(false);
        if (task.unreadVersion) {
          setReadError(null);
          setOpened({ requestId: task.id, version: task.unreadVersion });
        }
        if (unissuedPO.id === poId) return;
        setPoId(unissuedPO.id);
        setLegacyPaymentType('CASH_CHECK');
        setCheckNumber('');
        setPhysicalCheckSigned(false);
        setLedgerLogged(false);
        setValidationErrors(null);
        if (Array.isArray(task.itemsPayload)) {
          const formatted = (task.itemsPayload as BillingItemNode[]).map((item) => ({ itemName: item.itemName || 'Item Description', quantity: Number(item.quantity) || 1, unitPrice: Number(item.unitPrice) || 0 }));
          setBillingItems(formatted);
        } else setBillingItems([]);
      } else {
        setPoId(''); setBillingItems([]); setSystemError('No pending Purchase Order found for this request.');
      }
    }
  };

  const loadInitialQueue = useEffectEvent(syncCheckReleaseQueue);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.data) {
          setActiveUser(res.data);
          void loadInitialQueue(res.data.role);
        }
      })
      .catch(() => setSystemError('Failed to load session context. Please refresh.'))
      .finally(() => setUserLoading(false));
  }, []);

  if (userLoading) return <div className="min-h-[60dvh] flex items-center justify-center text-sm font-medium text-slate-500 font-sans">Loading session context…</div>;
  if (!activeUser || activeUser.role !== Role.Business_Office) {
    return <Card className="max-w-md w-full text-center mx-auto my-12"><h2 className="text-rose-700 font-bold text-sm">Access Restricted</h2><p className="text-slate-500 text-xs mt-2 leading-relaxed">Your account isn’t authorized for financial clearances. Available to the Business Office only.</p></Card>;
  }

  const queueTasks: (QueueTask & { unread: boolean; savedName: string; reviewCue?: string; queueDate?: string; viewOnly: boolean })[] = checkQueue.map((task) => {
    const poTarget = clearanceTarget(task.purchaseOrders);
    const poCode = poTarget ? poTarget.poNumber : 'PO Missing';
    return {
      id: task.id,
      unread: Boolean(task.unreadVersion),
      title: summarizeItems(task.itemsPayload).title,
      savedName: deriveItemSummaryTitle(task.itemsPayload),
      reviewCue: poTarget?.poNumber,
      queueDate: poTarget?.onlinePurchase?.updatedAt,
      viewOnly: !poTarget || !!poTarget.isCheckIssued || (!!poTarget.onlinePurchase && !['AWAITING_BO', 'AUTHORIZED'].includes(poTarget.onlinePurchase.stage)),
      subtitle: task.department?.code ? `${task.department.code} • ${poCode}` : poCode,
      createdAt: task.createdAt, department: `${task.department.code} · ${task.department.name}`, status: task.status, timing: task,
    dateLabel: new Date(task.createdAt).toLocaleDateString(),
      justificationPreview: task.justification,
    };
  });

  const checksVerified = Number(physicalCheckSigned) + Number(ledgerLogged);
  const quantityTotal = billingItems.reduce((sum, item) => sum + item.quantity, 0);
  const onlineStage = selectedPO?.onlinePurchase?.stage;
  const onlineStatus = onlineStage ? ONLINE_PURCHASE_STAGE_LABELS[onlineStage] : 'Awaiting checkout submission';
  const onlineLinkLabel = onlineStage === 'AWAITING_BO' ? 'Review submitted checkout'
    : onlineStage === 'AUTHORIZED' ? 'Open check release' : 'View online purchase';


  return (
    <PageShell compact className="business-clearance-page requisition-review-theme">
      <StageHeader title="Financial clearance" action={
        <Link href="/dashboard/po/online" className="clearance-link border border-slate-300 bg-white text-emerald-900 hover:bg-emerald-50">
          All provisional online cash purchases
        </Link>
      } />
      <SubmissionFeedback issue={submissionIssue} />
      {missingLink && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700">
          <p>The linked request isn’t in the current Financial Clearance queue. Select an available request below.</p>
          <button type="button" className="min-h-11 font-semibold underline" onClick={() => setMissingLink(false)}>Dismiss</button>
        </div>
      )}
      {readError && <p role="status" className="text-sm text-amber-900">{readError}</p>}
      {systemError && (!submissionIssue || systemError !== submissionIssue.message) && <ErrorBanner>{systemError}</ErrorBanner>}
      {transactionSuccess && <SuccessBanner>{transactionSuccess}</SuccessBanner>}
      <ReviewWorkspace paginationView="CLEARANCE" queueTitle="Financial clearance queue" tasks={queueTasks}
        loading={queueLoading} emptyMessage="No pending orders require financial clearance at this time."
        clearanceLayout onReselect={handleTaskSelection} queueUnavailable={queueUnavailable}
        hideRecordHeader={!!selectedPO}
        selectedId={selectedTask?.id || ''} onSelect={(id) => guard.request(() => handleTaskSelection(id))}
        selectedTaskLabel="Reviewing financial clearance">
        {!selectedTask ? <BusinessEmptySelection kind="order" /> : (
          <>
          {selectedPO?.onlinePurchase || selectedPO?.purchaseMethod === 'ONLINE_CASH' ? (
            <section key={`overview-${poId}`} aria-label="Online purchase overview" className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="wrap-anywhere text-base font-semibold text-slate-950">{selectedPO.poNumber}</h2>
                    <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-950">{onlineStatus}</span>
                  </div>
                  <p className="mt-1 wrap-anywhere text-slate-600">{selectedTask.department.name}</p>
                </div>
                <Link href={`/dashboard/po/online?poId=${poId}`} className="clearance-link bg-emerald-800 text-white hover:bg-emerald-950">
                  {onlineLinkLabel}
                </Link>
              </div>
              <p className="mt-2 wrap-anywhere font-semibold">{summarizeItems(selectedTask.itemsPayload).title}</p>
              <div className="mt-3 grid min-w-0 gap-3 border-t border-slate-200 pt-3 xl:grid-cols-2">
                <section className="min-w-0 space-y-1">
                  <h3 className="font-semibold text-slate-900">Request reason</h3>
                  <p className="whitespace-pre-wrap wrap-anywhere text-slate-700">{selectedTask.justification}</p>
                </section>
                {billingItems.length > 0 && <section className="min-w-0 space-y-1">
                  <h3 className="font-semibold text-slate-900">Item specifications ({billingItems.length})</h3>
                  <ul className="space-y-2">
                    {billingItems.map((item, index) => <li key={index} className="whitespace-pre-wrap wrap-anywhere text-slate-700">{item.quantity} × {clearanceItemSpecification(item.itemName)}</li>)}
                  </ul>
                </section>}
              </div>
              <div className="clearance-metadata mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-200 pt-2">
                <ReviewReference requestId={selectedTask.id} full />
                <WaitingTime record={selectedTask} />
              </div>
            </section>
          ) : <BusinessClearanceForm selectedTask={selectedTask} selectedPO={selectedPO} poId={poId}
            itemSummary={deriveItemSummaryTitle(selectedTask.itemsPayload)} paymentType={paymentType} checkNumber={checkNumber} billingItems={billingItems}
            physicalCheckSigned={physicalCheckSigned} ledgerLogged={ledgerLogged}
            calculatedBilledTotal={calculatedBilledTotal} quantityTotal={quantityTotal} checksVerified={checksVerified}
            isPending={isPending} validationErrors={validationErrors}
            onSubmit={handleFinancialClearanceSubmit} onPriceChange={handlePriceChange}
            onPaymentTypeChange={setLegacyPaymentType} onCheckNumberChange={setCheckNumber}
            onPhysicalCheckSignedChange={setPhysicalCheckSigned} onLedgerLoggedChange={setLedgerLogged} />}
          <PurchaseOrderDocuments key={poId} poId={poId} compact clearance />
          </>
        )}
      </ReviewWorkspace>
    </PageShell>
  );
}
