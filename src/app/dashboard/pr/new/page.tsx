// src/app/dashboard/pr/new/page.tsx
'use client';

import { SubmissionFeedback } from '@/components/ui/SubmissionFeedback';
import { describeSubmissionIssue, SubmissionResponseError, type SubmissionIssue } from '@/shared/submission-feedback';
import { actionFeedback, submissionFeedbackError } from '@/components/ui/action-feedback';

import React, { useState, useEffect, useRef, useTransition, useCallback } from 'react';
import { CircleAlert, ClipboardCheck, LoaderCircle, MessageSquareText, Minus, Plus, Trash2, X } from 'lucide-react';
import { RequesterPageHeader, RequesterSection, RequesterFieldError, TrackRequestsLink, requesterFieldClass, requesterPrimaryClass, requesterSecondaryClass } from '@/components/requesting/RequesterUI';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Role } from '@prisma/client';
import { AuthUser } from '@/shared/session';
import { DraftSaveButton, RequestDraftWorkspace, useRequestDrafts } from '@/components/requesting/RequestDrafts';
import { useUnsavedChanges, useUnsavedForm } from '@/components/ui/UnsavedChanges';
import RequestTemplates from '@/components/requesting/RequestTemplates';
import type { RequestDraftPayload } from '@/validation/request-draft.schema';
import { ItemCategory } from '@/components/requesting/ItemCategory';
import { draftItem, parseStoredItems, restoreItem, submittedItem, type PurchaseItemState } from '@/components/requesting/request-items';
import styles from '@/components/requesting/request-new.module.css';


interface ReturnFeedbackState {
  id?: string;
  remarks: string | null;
  createdAt: string;
  actor: { role: Role };
}

interface ZodSubErrors {
  _errors?: string[];
}

interface ZodFormErrors {
  justification?: ZodSubErrors;
  items?: Record<string, unknown>;
}

function itemValidationMessage(errors: ZodFormErrors['items'], index: number, field: string): string | undefined {
  const row = errors?.[String(index)];
  if (!row || typeof row !== 'object') return undefined;
  const entry = (row as Record<string, unknown>)[field];
  if (!entry || typeof entry !== 'object' || !('_errors' in entry)) return undefined;
  const messages = entry._errors;
  return Array.isArray(messages) ? messages.find((message): message is string => typeof message === 'string') : undefined;
}

function itemValidationMessages(errors: ZodFormErrors['items'], index: number): string[] {
  return ['itemName', 'quantity', 'unitPrice'].flatMap((field) => {
    const message = itemValidationMessage(errors, index, field);
    return message ? [message] : [];
  });
}



export default function NewPurchaseRequestPage() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const supportToolsRef = useRef<HTMLDetailsElement>(null);
  const supportPreferenceReadyRef = useRef<string | null>(null);
  const [templateInventory, setTemplateInventory] = useState({ count: 0, hasMore: false, loading: true });
  const revealSupportTools = useCallback(() => { if (supportToolsRef.current) supportToolsRef.current.open = true; }, []);

  const [activeUser, setActiveUser] = useState<AuthUser | null>(null);
  const [userLoading, setUserLoading] = useState<boolean>(true);
  const [returnedRequestId, setReturnedRequestId] = useState<string | null>(null);
  const [sourceDeclineId, setSourceDeclineId] = useState<string | null>(null);
  const [originalContext, setOriginalContext] = useState<{ fastTrack: boolean; proof: string | null } | null>(null);
  const [adminFeedback, setAdminFeedback] = useState<ReturnFeedbackState | null>(null);
  const [evaluatorFeedback, setEvaluatorFeedback] = useState<ReturnFeedbackState | null>(null);
  const [correctionLoadFailed, setCorrectionLoadFailed] = useState(false);
  const [submissionRecorded, setSubmissionRecorded] = useState(false);
  const allowedTemplateNavigationRef = useRef<string | null>(null);

  // Form States
  const [justification, setJustification] = useState<string>('');
  const [templateBusy, setTemplateBusy] = useState(false);

  const [items, setItems] = useState<PurchaseItemState[]>([
    { id: 'item-1', category: 'Monitors & Displays', name: '', specs: '', quantity: 1 },
  ]);

  const [submissionIssue, setSubmissionIssue] = useState<SubmissionIssue | null>(null);
  const [systemError, setSystemError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ZodFormErrors | null>(null);
  const errorBannerRef = useRef<HTMLDivElement>(null);

  const restoreDraft = useCallback((saved: RequestDraftPayload | null) => {
    setItems(saved ? saved.items.map((item, index) => restoreItem(item, `draft-item-${index + 1}`)) : [
      { id: 'item-1', category: 'Monitors & Displays', name: '', specs: '', quantity: 1 },
    ]);
    setJustification(saved?.justification ?? '');
    setSystemError(null); setSubmissionIssue(null); setFieldErrors(null);
  }, []);
  const draftsEnabled = !userLoading && activeUser?.role === Role.Requesting_Office && !returnedRequestId && !sourceDeclineId && !correctionLoadFailed;
  const requestPayload: RequestDraftPayload = {
    items: items.map(draftItem),
    justification, isDirectPoBypass: false, adminProofFilePath: '', attachedFileName: null, attachedFileSize: null, attachedFileIsImage: false,
  };
  const drafts = useRequestDrafts(draftsEnabled, requestPayload, restoreDraft);
  const supportPreferenceKey = activeUser ? `cpats:request-tools:${activeUser.id}:${activeUser.departmentId}` : null;
  useEffect(() => {
    supportPreferenceReadyRef.current = null;
    const tools = supportToolsRef.current;
    if (!draftsEnabled || !tools || !supportPreferenceKey) return;
    try { tools.open = localStorage.getItem(supportPreferenceKey) === 'open'; }
    catch { /* Storage may be unavailable; first use stays collapsed. */ }
    supportPreferenceReadyRef.current = supportPreferenceKey;
  }, [draftsEnabled, supportPreferenceKey]);

  const rememberSupportToggle = (event: React.SyntheticEvent<HTMLDetailsElement>) => {
    if (!supportPreferenceKey || supportPreferenceReadyRef.current !== supportPreferenceKey) return;
    try { localStorage.setItem(supportPreferenceKey, event.currentTarget.open ? 'open' : 'closed'); }
    catch { /* The disclosure remains usable without browser storage. */ }
  };
  const guard = useUnsavedForm(returnedRequestId || sourceDeclineId || 'ordinary', requestPayload, { enabled: !userLoading && activeUser?.role === Role.Requesting_Office && !correctionLoadFailed && !draftsEnabled && !submissionRecorded, blocked: isPending });
  const draftNavigation = useUnsavedChanges(drafts.dirty, { enabled: draftsEnabled && !submissionRecorded, blocked: isPending || templateBusy || drafts.busy, confirm: drafts.requestLeave, allowUnload: drafts.allowUnload });

  useEffect(() => {
    if (systemError) errorBannerRef.current?.focus();
  }, [systemError]);

  useEffect(() => {
    let cancelled = false;

    const query = new URLSearchParams(window.location.search);
    const returnId = query.get('returnId');
    const declineId = query.get('declineId');
    const templateNavigation = returnId
      ? `return:${returnId}`
      : declineId ? `decline:${declineId}` : null;

    if (templateNavigation && allowedTemplateNavigationRef.current !== templateNavigation) {
      const pendingNavigation = sessionStorage.getItem('cpats:request-template-navigation');
      sessionStorage.removeItem('cpats:request-template-navigation');
      if (pendingNavigation !== templateNavigation) {
        window.location.replace('/dashboard/pr/new');
        return;
      }
      allowedTemplateNavigationRef.current = templateNavigation;
    }

    const loadWorkspace = async () => {
      try {
        const authResponse = await fetch('/api/auth/me');
        const authResult = await authResponse.json();
        if (!authResponse.ok || !authResult.success || !authResult.data) {
          throw new Error('Failed to verify active institutional session.');
        }
        if (cancelled) return;
        setActiveUser(authResult.data);

        if ((!returnId && !declineId) || authResult.data.role !== Role.Requesting_Office) return;

        const sourceResponse = await fetch(
          returnId
            ? `/api/pr/return-correction?prId=${encodeURIComponent(returnId)}`
            : `/api/pr/declined-template?prId=${encodeURIComponent(declineId!)}`
        );
        const sourceResult = await sourceResponse.json();
        if (!sourceResponse.ok || !sourceResult.success || !sourceResult.data) {
          if (!cancelled) {
            setCorrectionLoadFailed(true);
            setSystemError(sourceResult.error || 'Unable to load this request.');
          }
          return;
        }
        if (cancelled) return;

        const returnedItems = parseStoredItems(sourceResult.data.itemsPayload);
        if (returnId) setReturnedRequestId(sourceResult.data.id);
        if (declineId) setSourceDeclineId(sourceResult.data.id);
        setJustification(sourceResult.data.justification || '');
        setItems(returnedItems.length > 0 ? returnedItems : [
          { id: 'returned-item-1', category: 'Monitors & Displays', name: '', specs: '', quantity: 1 },
        ]);
        setAdminFeedback(sourceResult.data.adminFeedback ?? null);
        setEvaluatorFeedback(sourceResult.data.returnFeedback || sourceResult.data.feedback || null);
        setOriginalContext({
          fastTrack: sourceResult.data.isDirectPoBypass === true,
          proof: sourceResult.data.adminProofFilePath || null,
        });

      } catch (error: unknown) {
        if (!cancelled) {
          setSystemError(error instanceof Error ? error.message : 'Failed to load the request workspace.');
        }
      } finally {
        if (!cancelled) setUserLoading(false);
      }
    };

    void loadWorkspace();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleItemChange = (
    id: string,
    field: keyof Omit<PurchaseItemState, 'id'>,
    value: string | number
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (field === 'quantity') {
          return { ...item, quantity: Math.max(1, Number(value) || 1) };
        }
        return { ...item, [field]: value };
      })
    );
  };

  const adjustQuantity = (id: string, delta: number) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        return { ...item, quantity: Math.max(1, item.quantity + delta) };
      })
    );
  };

  const addItemRow = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}`,
        category: 'Monitors & Displays',
        name: '', specs: '',
        quantity: 1,
      },
    ]);
  };

  const removeItemRow = (id: string) => {
    if (items.length > 1) {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const totalPhysicalUnits = items.reduce((sum, item) => sum + (item.quantity || 0), 0);

  const discardCorrection = () => {
    guard.request(() => window.location.assign('/dashboard/pr/new'));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (templateBusy || (draftsEnabled && (drafts.busy || drafts.loading || drafts.unavailable))) return;
    setSystemError(null); setSubmissionIssue(null);
    setFieldErrors(null);

    if (!activeUser || activeUser.role !== Role.Requesting_Office) {
      setSystemError('Access Restricted: Only authorized Requesting Offices can submit purchase requests.');
      return;
    }

    for (const [index, item] of items.entries()) {
      const pending = item.editingCategory !== undefined;
      if (pending || !item.name.trim()) {
        setSystemError('Item ' + (index + 1) + (pending ? ': Confirm or cancel the custom category.' : ': Enter an item name.'));
        document.getElementById(item.id + (pending ? '-custom' : '-name'))?.focus();
        return;
      }
    }
    const formattedPayloadItems = items.map(submittedItem);

    startTransition(async () => {
      let committed = false;
      try {
        const payload = {
          ...(draftsEnabled && drafts.active ? { draftId: drafts.active.id, draftVersion: drafts.active.version } : {}),
          ...(returnedRequestId && { prId: returnedRequestId, correctionId: evaluatorFeedback?.id }),
          justification,
          items: formattedPayloadItems,
        };

        const response = await fetch(
          returnedRequestId ? '/api/pr/return-correction' : '/api/pr/create',
          {
            method: returnedRequestId ? 'PATCH' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
          if (response.status === 422 && result.errors) {
            setFieldErrors(result.errors);
            throw new SubmissionResponseError(response.status, 'Please review highlighted fields before proceeding.');
          }
          throw new SubmissionResponseError(response.status, result.error || 'A system exception occurred while submitting your request.');
        }

        committed = true;
        guard.markClean(); draftNavigation.clear(); drafts.markSubmitted(); setSubmissionRecorded(true);
        actionFeedback(result.replayed ? 'Request already submitted' : returnedRequestId ? 'Correction submitted' : 'Request submitted',
          result.replayed ? 'The original submission was already saved. Find the same request in Track Requests.' : `Request ${result.data?.id || returnedRequestId || ''} was sent to Business Office review.`);
        // Transient presentation feedback only; success follows the server response.
        try {
          sessionStorage.setItem('cpats:request-submitted', JSON.stringify({
            id: result.data?.id || returnedRequestId,
            corrected: Boolean(returnedRequestId),
          }));
        } catch {
          // Storage restrictions must not block a successful submission.
        }
        router.refresh();
        router.push('/dashboard/pr/track');
      } catch (err: unknown) {
        setSubmissionIssue({ ...describeSubmissionIssue(err, committed), reference: returnedRequestId || drafts.active?.id || undefined });
        if (!committed) submissionFeedbackError(err);
        else actionFeedback('Saved; refresh needed', 'Your action was recorded. Refresh the workspace to see the latest queue.', 'info');
        if (!committed) setSystemError(err instanceof Error ? err.message : 'An unexpected exception occurred.');
      }
    });
  };

  if (userLoading) {
    return (
      <div role="status" className={`min-h-[60dvh] flex flex-col items-center justify-center space-y-3 font-sans ${styles.route}`}>
        <div className="w-8 h-8 border-3 border-emerald-700 border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-semibold text-slate-500 tracking-wide">
          Loading Department Workspace…
        </span>
      </div>
    );
  }

  if (!activeUser || activeUser.role !== Role.Requesting_Office) {
    return (
      <div className={`max-w-md mx-auto my-12 p-6 bg-white border border-rose-200 rounded-2xl shadow-sm text-center font-sans space-y-3 ${styles.route}`}>
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto text-xl font-bold">
          !
        </div>
        <h2 className="text-base font-bold text-slate-900">Access Restricted</h2>
        <p className="text-sm text-slate-500 leading-relaxed">
          Your account (<span className="font-semibold text-slate-700">{activeUser?.role.replace(/_/g, ' ') || 'Guest'}</span>) is not permitted to initiate purchase requests.
        </p>
        <Link
          href="/dashboard"
          className="inline-block text-xs font-bold text-emerald-700 hover:text-emerald-800 underline pt-2"
        >
          Return to Dashboard →
        </Link>
      </div>
    );
  }

  if (correctionLoadFailed) {
    return (
      <div className={`max-w-lg mx-auto my-12 p-6 bg-white border border-orange-200 rounded-2xl shadow-sm text-center font-sans space-y-4 ${styles.route}`}>
        <div className="w-12 h-12 rounded-full bg-orange-50 text-orange-700 flex items-center justify-center mx-auto text-xl font-bold">
          !
        </div>
        <h2 className="text-base font-bold text-slate-900">Request details unavailable</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          {systemError || 'These request details are no longer available.'}
        </p>
        <Link
          href="/dashboard/pr/track"
          className="inline-flex min-h-10 items-center justify-center rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white hover:bg-emerald-800"
        >
          Return to Department Records
        </Link>
      </div>
    );
  }

  const modeTitle = returnedRequestId ? 'Correct returned request' : sourceDeclineId ? 'New request from declined record' : 'Requisition and Issue Voucher';
  const submitLabel = returnedRequestId ? 'Resubmit corrected request' : 'Submit purchase request';
  const nextStep = returnedRequestId
    ? 'Your corrections update this request and return it to the Business Office for review.'
    : sourceDeclineId
    ? 'Submitting creates a new request. The original declined record stays unchanged.'
    : 'Your request goes to the Business Office for review and recording.';

  return (
    <main className={`requester-workspace mx-auto w-full text-slate-900 ${styles.route} ${styles.page}`}>
      <RequesterPageHeader waveBackground title={modeTitle} description={returnedRequestId ? 'Use the evaluator’s feedback to revise your saved details, then resubmit the same request.' : sourceDeclineId ? 'Review the saved details and feedback before creating a new request.' : 'Tell us what your department needs and why. You can check your details before submitting.'} department={`${activeUser.departmentName} (${activeUser.departmentCode})`} action={<TrackRequestsLink />} />

      {draftsEnabled && <details ref={supportToolsRef} className={styles.tools} onToggle={rememberSupportToggle}>
        <summary title="Drafts & templates"><span aria-hidden="true" className={styles.toolsToggle}><Plus className="size-4" /></span><span className={styles.toolsLabel}>Drafts ({drafts.loading ? '…' : `${drafts.drafts.length}${drafts.nextPage !== null ? '+' : ''}`}) · Templates ({templateInventory.loading ? '…' : `${templateInventory.count}${templateInventory.hasMore ? '+' : ''}`})</span><span role="status" className={styles.draftStatus} title={drafts.active ? `Last saved ${new Date(drafts.active.updatedAt).toLocaleString('en-PH')}` : undefined}>{drafts.loading ? 'Loading…' : drafts.dirty ? 'Unsaved changes' : drafts.active ? 'Draft saved' : 'Not yet saved'}</span></summary>
        <div className={styles.support}>
        <RequestDraftWorkspace drafts={drafts} disabled={isPending || templateBusy} onAttention={revealSupportTools} />
        <RequestTemplates payload={requestPayload} disabled={isPending || drafts.busy || drafts.loading || drafts.unavailable || !!drafts.pendingOpen || !!drafts.pendingRemove} onUse={drafts.requestTemplate} onBusyChange={setTemplateBusy} onAttention={revealSupportTools} onInventoryChange={setTemplateInventory} />
        </div>
      </details>}

      <SubmissionFeedback issue={submissionIssue} />
      {systemError && (!submissionIssue || systemError !== submissionIssue.message || submissionIssue.kind === 'validation') && (
        <div ref={errorBannerRef} role="alert" tabIndex={-1} className="mb-6 flex scroll-mt-36 items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-900 focus:outline-2 focus:outline-rose-700">
          <CircleAlert className="mt-1 size-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1"><p className="font-semibold">Please review your request</p><p className="break-words">{systemError}</p>
            {fieldErrors && <ul className="mt-2 space-y-1">
              {fieldErrors.justification?._errors?.map((message) => <li key={message}><a className="underline underline-offset-2" href="#justification">Reason for the request: {message}</a></li>)}
              {items.map((item, index) => { const errors = itemValidationMessages(fieldErrors.items, index); return errors.length > 0 ? <li key={item.id}><a className="underline underline-offset-2" href={`#${item.id}-${itemValidationMessage(fieldErrors.items, index, 'itemName') ? 'name' : 'quantity'}`}>Item {index + 1}: {errors.join(' ')}</a></li> : null; })}
            </ul>}
          </div>
          <button type="button" onClick={() => setSystemError(null)} aria-label="Dismiss request error" className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-rose-100"><X className="size-5" aria-hidden="true" /></button>
        </div>
      )}

      {(returnedRequestId || sourceDeclineId) && (
        <section aria-label="Evaluator feedback" className={`mb-6 rounded-xl border p-4 sm:p-5 ${returnedRequestId ? 'border-amber-300 bg-amber-50' : 'border-rose-200 bg-rose-50'}`}>
          <div className="flex items-start gap-3">
            <MessageSquareText className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold">{returnedRequestId ? 'What needs to change' : 'Feedback on the original request'}</h2>
              {adminFeedback && <>
                <h3 className="mt-3 text-sm font-semibold">Original Admin Office feedback</h3>
                <p className="whitespace-pre-wrap break-words">{adminFeedback.remarks?.replace(/^Admin Execution Node .*?Reason: /, '')}</p>
                <time className="text-xs" dateTime={adminFeedback.createdAt}>{new Date(adminFeedback.createdAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}</time>
                <h3 className="mt-3 text-sm font-semibold">Business Office instructions</h3>
              </>}
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">{evaluatorFeedback?.remarks || 'No specific decision note was provided.'}</p>
              {evaluatorFeedback && <p className="mt-3 text-xs leading-5 text-slate-700">{evaluatorFeedback.actor.role.replace(/_/g, ' ')} · {new Date(evaluatorFeedback.createdAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}</p>}
              <p className="mt-3 text-sm font-medium leading-6">{nextStep}</p>
              <p className="mt-1 break-all font-mono text-xs text-slate-600">Original reference: {returnedRequestId || sourceDeclineId}</p>
              {originalContext && <div className="mt-2 text-sm text-slate-800">
                <p>Original request · {originalContext.fastTrack ? 'Fast-track' : 'Standard'}</p>
                {originalContext.proof && <a href={originalContext.proof} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">View original approval document</a>}
                {sourceDeclineId && <p>The new request starts a separate review. Previous approvals do not carry over.</p>}
              </div>}
            </div>
          </div>
        </section>
      )}

      <form onSubmit={handleSubmit} className={`grid min-w-0 items-start ${styles.form}`} aria-busy={isPending}>
        <fieldset disabled={templateBusy || (draftsEnabled && (drafts.busy || drafts.loading))} className="min-w-0 space-y-6">
          <RequesterSection id="requested-items" number="1" title="Requested items" description="List each item, its specifications, and the quantity your department needs.">
            <div className="space-y-4">
              {items.map((item, index) => {
                const errors = itemValidationMessages(fieldErrors?.items, index);
                const nameError = itemValidationMessage(fieldErrors?.items, index, 'itemName');
                const quantityError = itemValidationMessage(fieldErrors?.items, index, 'quantity');
                return (
                  <fieldset key={item.id} className={`min-w-0 rounded-lg border border-slate-200 bg-slate-50/60 ${styles.item}`}>
                    <legend className="px-1 text-sm font-semibold text-slate-700">Item {index + 1}</legend>
                    <div className={`min-w-0 ${styles.itemGrid}`}>
                      <ItemCategory item={item} update={patch => setItems(rows =>
                        rows.map(row => row.id === item.id ? { ...row, ...patch } : row))} />
                      <div className="min-w-0">
                        <label htmlFor={`${item.id}-quantity`} className="mb-2 block text-sm font-medium text-slate-800">Quantity <span className="text-rose-700">*</span></label>
                        <div className={`overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:ring-2 focus-within:ring-emerald-700/15 ${styles.quantity}`}>
                          <button type="button" onClick={() => adjustQuantity(item.id, -1)} aria-label={`Decrease quantity for item ${index + 1}`} className="grid h-full w-11 shrink-0 place-items-center text-slate-700 hover:bg-slate-100"><Minus className="size-4" aria-hidden="true" /></button>
                          <input id={`${item.id}-quantity`} type="number" min={1} required value={item.quantity || ''} onChange={(e) => handleItemChange(item.id, 'quantity', e.target.value)} aria-invalid={Boolean(quantityError)} aria-describedby={quantityError ? `${item.id}-error` : undefined} className="h-full w-16 min-w-0 border-x border-slate-200 bg-white px-1 text-center text-sm font-semibold tabular-nums outline-none" />
                          <button type="button" onClick={() => adjustQuantity(item.id, 1)} aria-label={`Increase quantity for item ${index + 1}`} className="grid h-full w-11 shrink-0 place-items-center text-slate-700 hover:bg-slate-100"><Plus className="size-4" aria-hidden="true" /></button>
                        </div>
                      </div>
                      <button type="button" onClick={() => removeItemRow(item.id)} disabled={items.length === 1} aria-label={`Remove item ${index + 1}`} title={items.length === 1 ? 'Keep at least one item in your request' : 'Remove this item'} className="inline-flex min-h-11 self-end justify-self-end items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-rose-800 hover:bg-rose-50 disabled:cursor-not-allowed disabled:text-slate-500"><Trash2 className="size-4" aria-hidden="true" />Remove</button>
                      <div className="col-span-full min-w-0">
                        <label htmlFor={item.id + '-name'} className="mb-2 block text-sm font-medium text-slate-800">Item name *</label>
                        <textarea rows={1} id={item.id + '-name'} required placeholder="Wireless mouse" value={item.name}
                          onChange={e => handleItemChange(item.id, 'name', e.target.value)}
                          aria-invalid={Boolean(nameError)} aria-describedby={errors.length ? item.id + '-error' : undefined}
                          className={requesterFieldClass + ' scroll-mt-36 resize-y'} />
                      </div>
                      <div className="min-w-0">
                        <label htmlFor={item.id + '-specs'} className="mb-2 block text-sm font-medium text-slate-800">Specifications <span className="text-xs font-normal text-slate-600">(optional)</span></label>
                        <textarea id={item.id + '-specs'} rows={2} placeholder="Bluetooth, rechargeable, 1600 DPI" value={item.specs}
                          onChange={e => handleItemChange(item.id, 'specs', e.target.value)} className={requesterFieldClass + ' scroll-mt-36 resize-y'} />
                      </div>
                    </div>
                    <RequesterFieldError id={`${item.id}-error`} message={errors.join(' ')} />
                  </fieldset>
                );
              })}
            </div>
            <button type="button" onClick={addItemRow} className={`${requesterSecondaryClass} mt-4 w-full border-dashed`}><Plus className="size-4" aria-hidden="true" />Add another item</button>
          </RequesterSection>

          <RequesterSection id="request-reason" number="2" title="Reason for the request" description="Explain how these items will support your department’s work.">
            <label htmlFor="justification" className="mb-2 block text-sm font-medium text-slate-800">Justification <span className="text-rose-700">*</span></label>
            <textarea id="justification" required rows={4} value={justification} onChange={(e) => setJustification(e.target.value)} placeholder="For example, replace damaged monitors in Laboratory 2 so students can complete their programming activities." aria-invalid={Boolean(fieldErrors?.justification?._errors?.length)} aria-describedby={`justification-help${fieldErrors?.justification?._errors?.length ? ' justification-error' : ''}`} className={`${requesterFieldClass} scroll-mt-36 resize-y`} />
            <p id="justification-help" className="mt-2 text-xs leading-5 text-slate-600">At least 10 characters. Include the purpose and where the items will be used.</p>
            <RequesterFieldError id="justification-error" message={fieldErrors?.justification?._errors?.[0]} />
          </RequesterSection>

        </fieldset>

        <aside aria-labelledby="request-summary-title" className={`min-w-0 ${styles.summary}`}>
          <div className={`rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6`}>
            <div className={styles.summaryBody}>
            <div className="flex items-center gap-2"><ClipboardCheck className="size-5 text-emerald-800" aria-hidden="true" /><h2 id="request-summary-title" className="text-base font-semibold text-slate-950">Request summary</h2></div>
            <dl className="mt-5 grid grid-cols-2 gap-4 border-y border-slate-200 py-4"><div><dt className="text-xs text-slate-600">Line items</dt><dd className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{items.length}</dd></div><div><dt className="text-xs text-slate-600">Total units</dt><dd className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{totalPhysicalUnits}</dd></div></dl>
            <details className={styles.summaryItems}>
              <summary className="cursor-pointer font-medium text-slate-700">Review requested items</summary>
              <ul className="space-y-2 pb-2" aria-label="Items in your request">{items.map((item, index) => <li key={item.id} className="flex items-start gap-3 text-sm leading-5"><span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]"><span className="block font-medium text-slate-800">{item.name || 'Item ' + (index + 1)}</span><span className="block text-xs text-slate-600">{item.editingCategory !== undefined ? 'Category pending confirmation' : item.customCategory || item.category}</span>{item.specs && <span className="mt-1 block text-xs leading-5 text-slate-600">{item.specs}</span>}</span><span className="shrink-0 font-semibold tabular-nums text-slate-700">× {item.quantity}</span></li>)}</ul>
            </details>
            <div className="mt-5 rounded-lg bg-emerald-50 p-3.5"><h3 className="text-sm font-semibold text-emerald-950">What happens next</h3><p className="mt-1 text-sm leading-6 text-emerald-900">{nextStep}</p></div>
            <details className="mt-4 text-sm"><summary className="cursor-pointer py-2 font-medium text-slate-700">About the review process</summary><ol className="mt-2 space-y-3 border-l border-slate-200 pl-4 text-sm leading-6 text-slate-600"><li><strong className="font-medium text-slate-900">Requesting Office</strong><br />Specifications and justification are submitted.</li><li><strong className="font-medium text-slate-900">Business Office</strong><br />Item necessity and budget are checked.</li><li><strong className="font-medium text-slate-900">Administration</strong><br />Executive authorization is recorded.</li><li><strong className="font-medium text-slate-900">Purchasing and Receiving</strong><br />Purchase order, financial release, and receiving are recorded.</li></ol></details>
            </div>
            <div className={`mt-5 hidden shrink-0 space-y-2 border-t border-slate-200 pt-5 lg:block ${styles.summaryActions}`}>
              {draftsEnabled && <DraftSaveButton drafts={drafts} disabled={isPending || templateBusy} className="w-full" />}
              <button type="submit" disabled={isPending || templateBusy || (draftsEnabled && (drafts.busy || drafts.loading || drafts.unavailable))} className={`${requesterPrimaryClass} w-full`}>{isPending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{isPending ? returnedRequestId ? 'Resubmitting…' : 'Submitting…' : submitLabel}</button>
              {returnedRequestId || sourceDeclineId ? <button type="button" onClick={discardCorrection} className={`${requesterSecondaryClass} w-full text-rose-800`}>Discard changes and start new</button> : <Link href="/dashboard/pr/track" className={`${requesterSecondaryClass} w-full`}>Cancel and return to requests</Link>}
            </div>
          </div>
        </aside>

        <div className={`fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white lg:hidden ${styles.mobileActions}`}>
          <div className="mx-auto max-w-7xl"><p className="mb-2 text-xs text-slate-600">{items.length} {items.length === 1 ? 'item' : 'items'} · {totalPhysicalUnits} {totalPhysicalUnits === 1 ? 'unit' : 'units'}</p>
            <div className="flex flex-wrap gap-2">
              {returnedRequestId || sourceDeclineId ? <button type="button" onClick={discardCorrection} className={`${requesterSecondaryClass} text-rose-800`}>Discard</button> : <DraftSaveButton drafts={drafts} disabled={isPending || templateBusy} className="min-w-0 flex-1 px-2" />}
              <button type="submit" disabled={isPending || templateBusy || (draftsEnabled && (drafts.busy || drafts.loading || drafts.unavailable))} className={`${requesterPrimaryClass} min-w-0 flex-1 px-3`}>{isPending && <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />}{isPending ? returnedRequestId ? 'Resubmitting…' : 'Submitting…' : returnedRequestId ? 'Resubmit request' : 'Submit request'}</button>
            </div>
            {!returnedRequestId && !sourceDeclineId && <Link href="/dashboard/pr/track" className="mt-1 block py-1 text-center text-xs font-medium text-slate-600 underline underline-offset-2">Cancel and return to requests</Link>}
          </div>
        </div>
      </form>
    </main>
  );
}
