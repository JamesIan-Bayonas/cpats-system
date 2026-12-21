'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ClipboardList, LoaderCircle, Search, X } from 'lucide-react';
import { QueueFilters, useQueueFilters } from '@/components/ui/QueueFilters';
import { adminReviewPage as reviewPage } from '@/shared/admin-presentation';
import { matchesQueueFilters, orderBusinessTasks } from '@/shared/queue-insights';
import type { QueueTask } from '@/components/ui/WorkflowUI';
import './business-evaluation-workspace.css';
import '@/components/ui/requisition-review-theme.css';
import { ReviewReference } from '@/components/ui/ReviewReference';
import { ReviewPreviewCard, ReviewRecordHeader, useReviewViewport } from '@/components/ui/ReviewPresentation';
import '@/components/ui/review-workspace.css';

export function BusinessEvaluationWorkspace({ queueTitle, tasks, loading, emptyMessage, emptyTitle, selectedId, onSelect, onReselect, selectedTaskLabel, compactTools = false, historyFilters, paginationView, clearanceLayout = false, hideRecordHeader = false, queueUnavailable = false, children }: {
  queueTitle: string; tasks: (QueueTask & { unread?: boolean; queueDate?: string; viewOnly?: boolean; reviewCue?: string; category?: string; savedName?: string })[]; loading: boolean; emptyMessage: string; emptyTitle?: string; selectedId: string;
  onReselect?: (id: string) => void;
  onSelect: (id: string) => void; selectionLabel?: string; selectedTaskLabel?: string;
  clearanceLayout?: boolean; hideRecordHeader?: boolean; queueUnavailable?: boolean;
  renderTaskDetails?: (task: QueueTask) => ReactNode; compactTools?: boolean; historyFilters?: ReactNode; paginationView?: string; children: ReactNode;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useQueueFilters();
  const [pageState, setPageState] = useState({ view: paginationView, selectedId, page: 1 });
  const [listOpen, setListOpen] = useState(false);
  const root = useRef<HTMLElement>(null), list = useRef<HTMLElement>(null), scroll = useRef<HTMLDivElement>(null), detail = useRef<HTMLDivElement>(null);
  useReviewViewport(root, detail, selectedId, !clearanceLayout);
  const position = useRef<{ page: number; scroll: number; trigger: HTMLButtonElement | null } | null>(null);
  const lastSelected = useRef('');
  const currentTask = tasks.find(task => task.id === selectedId);
  const filtersActive = !!searchQuery || Object.values(filters).some(Boolean);
  const changePage = (page: number) => {
    setPageState({ view: paginationView, selectedId, page });
    if (scroll.current) scroll.current.scrollTop = 0;
  };
  const clearSearch = (event: React.MouseEvent<HTMLButtonElement>) => {
    setSearchQuery('');
    changePage(1);
    event.currentTarget.parentElement?.querySelector('input')?.focus();
  };
  // Same matching fields and rules as the original Business queue.
  const [oldestFirst, setOldestFirst] = useState(false);
  const [pageSize, setPageSize] = useState(10);
  const filteredTasks = orderBusinessTasks(tasks.filter(task => {
    if (!matchesQueueFilters(task, filters)) return false;
    const q = searchQuery.toLowerCase().trim();
    return !q || task.title.toLowerCase().includes(q) || task.savedName?.toLowerCase().includes(q) || task.subtitle.toLowerCase().includes(q) || task.id.toLowerCase().includes(q) || task.department?.toLowerCase().includes(q) || (task.justificationPreview && task.justificationPreview.toLowerCase().includes(q));
  }), oldestFirst);
  const selectedIndex = paginationView === undefined ? -1 : filteredTasks.findIndex(task => task.id === selectedId);
  const requestedPage = pageState.view === paginationView && pageState.selectedId === selectedId
    ? pageState.page
    : Math.floor(Math.max(0, selectedIndex) / pageSize) + 1;
  const pagination = reviewPage(filteredTasks, requestedPage, pageSize);
  const visibleTasks = paginationView === undefined ? filteredTasks : pagination.records;

  useEffect(() => {
    if (!selectedId || lastSelected.current === selectedId) return;
    const frame = requestAnimationFrame(() => {
      lastSelected.current = selectedId;
      setListOpen(false);
      if (clearanceLayout || !window.matchMedia('(min-width: 64rem)').matches) { detail.current?.focus({ preventScroll: true }); detail.current?.scrollIntoView({ block: 'start' }); }
    });
    return () => cancelAnimationFrame(frame);
  }, [clearanceLayout, selectedId]);
  useEffect(() => {
    const element = root.current, header = document.querySelector<HTMLElement>('header.sticky');
    if (!element) return;
    const measure = () => {
      const height = header?.getBoundingClientRect().height || 0;
      element.style.setProperty('--business-header-height', height + 'px');
      if (compactTools) element.closest('main')?.style.setProperty('--business-shell-height', height + 'px');
      element.dataset.sticky = String(window.innerHeight - height >= 400);
    };
    const observer = new ResizeObserver(measure);
    if (header) observer.observe(header);
    measure(); window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); if (compactTools) element.closest('main')?.style.removeProperty('--business-shell-height'); };
  }, [compactTools]);
  const dashboardScroller = () => clearanceLayout ? root.current?.closest('.cpats-dashboard-content') : null;
  const choose = (id: string) => {
    position.current = { page: dashboardScroller()?.scrollTop ?? window.scrollY, scroll: scroll.current?.scrollTop || 0, trigger: document.activeElement instanceof HTMLButtonElement ? document.activeElement : null };
    if (id === selectedId) {
      onReselect?.(id);
      setListOpen(false);
      requestAnimationFrame(() => { detail.current?.focus({ preventScroll: true }); detail.current?.scrollIntoView({ block: 'start' }); });
      return;
    }
    // Visibility changes only after the parent's existing guard accepts selection.
    onSelect(id);
  };
  const back = () => {
    setListOpen(true);
    requestAnimationFrame(() => {
      if (position.current) {
        if (scroll.current) scroll.current.scrollTop = position.current.scroll;
        const scroller = dashboardScroller();
        if (scroller) scroller.scrollTop = position.current.page;
        else window.scrollTo({ top: position.current.page, behavior: 'instant' });
      }
      const trigger = position.current?.trigger?.isConnected ? position.current.trigger : scroll.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      if (trigger) trigger.focus({ preventScroll: true }); else list.current?.focus({ preventScroll: true });
    });
  };
  return <section ref={root} aria-label="Business Office review workspace" data-empty-queue={!loading && tasks.length === 0 && !selectedId} data-mobile-view={selectedId && !listOpen ? 'detail' : 'queue'} className="business-review-workspace">
    {compactTools && <div className="business-fiscal-list-tools">
        <div className="business-fiscal-search relative min-w-0"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-600" aria-hidden="true" /><input type="search" aria-label={`Search ${queueTitle}`} placeholder="Search items, office, or reference" value={searchQuery} onChange={event => { setSearchQuery(event.target.value); changePage(1); }} className="w-full min-w-0 rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-12" />{searchQuery && <button type="button" aria-label="Clear queue search" onClick={clearSearch} className="business-clear-search absolute right-1 top-1/2 grid -translate-y-1/2 place-items-center"><X className="size-4" aria-hidden="true" /></button>}</div>
      {historyFilters}

        <div className="business-queue-filters"><details><summary className="cursor-pointer text-sm font-semibold text-slate-700">Additional filters{Object.values(filters).some(Boolean) ? ' · applied' : ''}</summary><QueueFilters compact records={tasks} value={filters} onChange={value => { setFilters(value); changePage(1); }} onClear={() => setSearchQuery('')} /></details>{currentTask && !filteredTasks.some(task => task.id === selectedId) && <p role="status" className="mt-2 text-xs text-slate-600">The open record is outside these filters. Its form remains open.</p>}</div>
    </div>}
    <aside ref={list} tabIndex={-1} aria-label={queueTitle} className="business-review-list rounded-lg border border-slate-200 bg-white">
      <div className="space-y-1 border-b border-slate-200 p-4"><div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{queueTitle}</h2>
          <select className="min-h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm" aria-label={queueTitle + ' order'}
            value={oldestFirst ? 'oldest' : 'newest'} onChange={event => { setOldestFirst(event.target.value === 'oldest'); changePage(1); }}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>{(!compactTools || loading || filtersActive) && <p role="status" className="text-xs text-slate-600">{loading ? 'Loading…' : `${filteredTasks.length} of ${tasks.length} records`}</p>}</div>
      <div className="business-review-list-body">
        {!compactTools && <>
        <div className="relative m-3"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-600" aria-hidden="true" /><input type="search" aria-label={`Search ${queueTitle}`} placeholder="Search items, office, or reference" value={searchQuery} onChange={event => { setSearchQuery(event.target.value); changePage(1); }} className="w-full min-w-0 rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-12" />{searchQuery && <button type="button" aria-label="Clear queue search" onClick={clearSearch} className="business-clear-search absolute right-1 top-1/2 grid -translate-y-1/2 place-items-center"><X className="size-4" aria-hidden="true" /></button>}</div>
        <div className="business-queue-filters mx-3 mb-3"><details><summary className="cursor-pointer text-sm font-semibold text-slate-700">Additional filters{Object.values(filters).some(Boolean) ? ' · applied' : ''}</summary><QueueFilters compact records={tasks} value={filters} onChange={value => { setFilters(value); changePage(1); }} onClear={() => setSearchQuery('')} /></details>{currentTask && !filteredTasks.some(task => task.id === selectedId) && <p role="status" className="mt-2 text-xs text-slate-600">The open record is outside these filters. Its form remains open.</p>}</div>
        </>}
        {queueUnavailable && <p role="alert" className="mx-3 mb-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">Could not load the queue. Refresh to check for pending orders.</p>}
        <div ref={scroll} tabIndex={0} role="region" aria-label={queueTitle + ' records'} className="business-review-list-scroll space-y-1 p-2">
          {loading ? <p role="status" className="flex items-center gap-2 px-3 py-8 text-sm text-slate-600"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />Loading requests…</p> : !filteredTasks.length ? <div className="px-3 py-6 text-center"><ClipboardList className="mx-auto size-6 text-slate-500" aria-hidden="true" /><p className="mt-3 text-sm font-semibold">{emptyTitle || (queueUnavailable && !tasks.length ? 'Queue unavailable' : filtersActive ? 'No matching records' : 'Queue clear')}</p><p className="mt-1 text-sm leading-6 text-slate-600">{queueUnavailable && !tasks.length ? null : filtersActive && !emptyTitle ? 'Adjust the filters or clear them to see the full queue.' : emptyMessage}</p></div> : visibleTasks.map(task => <ReviewPreviewCard key={task.id} task={task} reviewCue={task.reviewCue} category={task.category} wrapTitle={compactTools || clearanceLayout} selected={task.id === selectedId} onSelect={choose} />)}
        </div>
      </div>
      {paginationView !== undefined && !loading && filteredTasks.length > 0 && (
        <nav aria-label={queueTitle + ' pages'} className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-2 text-xs">
          <button type="button" className="min-h-10 rounded-lg border border-slate-300 px-2 disabled:opacity-50" disabled={pagination.page === 1} onClick={() => changePage(pagination.page - 1)}>Previous</button>
          <label className="flex items-center gap-1">Rows
            <select aria-label={queueTitle + ' rows per page'} value={pageSize} className="min-h-10 rounded-lg border border-slate-300 bg-white px-1"
              onChange={event => { setPageSize(Number(event.target.value)); changePage(1); }}>
              {[3, 5, 10].map(size => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
          <span role="status">Page {pagination.page} of {pagination.totalPages}</span>
          <button type="button" className="min-h-10 rounded-lg border border-slate-300 px-2 disabled:opacity-50" disabled={pagination.page === pagination.totalPages} onClick={() => changePage(pagination.page + 1)}>Next</button>
        </nav>
      )}
    </aside>
    <div ref={detail} tabIndex={-1} role="region" aria-label={selectedId ? selectedTaskLabel : 'Request details'} className="business-review-detail min-w-0">
      {selectedId && <button type="button" onClick={back} className="mb-3 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 lg:hidden">Back to records</button>}{!compactTools && !hideRecordHeader && currentTask && <ReviewRecordHeader task={currentTask} showJustification />}{children}
    </div>
  </section>;
}

export function BusinessRequestPanels({ requestId, title, category, status, context, hideContext = false, overview, history }: {
  requestId: string; title: string; category?: string; status: string; context: string; hideContext?: boolean; overview: ReactNode; history: ReactNode;
}) {
  const [tab, setTab] = useState('overview');
  const id = useId();
  const tabs = [{ id: 'overview', label: 'Overview' }, { id: 'history', label: 'Workflow history' }];
  return <div className="business-request-panels">
    <section aria-label="Selected Business request context" className="business-request-summary rounded-lg border border-slate-200 bg-white p-4">
      <div className="business-request-title-row"><h2 title={title} className="break-words min-w-0 text-base font-semibold leading-6">{title}</h2><span data-business-status={status} className="business-status-badge rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium">{status.replaceAll('_', ' ')}</span></div>
      {category && <p className="text-xs text-slate-600">{category}</p>}
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        {!hideContext && <p className="text-xs text-slate-600">{context}</p>}
        <ReviewReference requestId={requestId} />
      </div>
      <div role="tablist" aria-label="Business request detail sections" className="business-detail-tabs">
        {tabs.map((option, index) => <button key={option.id} type="button" role="tab" id={`${id}-tab-${option.id}`} aria-controls={`${id}-panel-${option.id}`} aria-selected={tab === option.id} tabIndex={tab === option.id ? 0 : -1} className="business-detail-tab" onClick={() => setTab(option.id)} onKeyDown={event => {
          const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
          if (next < 0) return;
          event.preventDefault(); setTab(tabs[next].id); document.getElementById(`${id}-tab-${tabs[next].id}`)?.focus();
        }}>{option.label}</button>)}
      </div>
    </section>
    <div role="tabpanel" id={`${id}-panel-overview`} aria-labelledby={`${id}-tab-overview`} hidden={tab !== 'overview'} tabIndex={0}>

      {overview}
    </div>
    <div role="tabpanel" id={`${id}-panel-history`} aria-labelledby={`${id}-tab-history`} hidden={tab !== 'history'} tabIndex={0}>{history}</div>
  </div>;
}

export function BusinessEvaluationActionBar({ children, description }: {
  children: ReactNode; description?: string;
}) {
  const bar = useRef<HTMLElement>(null);
  const [decisionVisible, setDecisionVisible] = useState(false);
  useEffect(() => {
    const element = bar.current, form = element?.closest('form');
    const pane = form?.closest('.business-review-detail');
    const decision = form?.querySelector('#business-decision-controls');
    const summary = form?.querySelector('.business-request-summary');
    if (!element || !form || !pane || !decision) return;

    const measure = () => {
      const footer = element.getBoundingClientRect();
      const viewport = pane.getBoundingClientRect();
      const controls = decision.getBoundingClientRect();
      const top = Math.max(viewport.top, summary?.getBoundingClientRect().bottom ?? viewport.top, 0);
      const bottom = Math.min(viewport.bottom, footer.top, window.innerHeight);
      form.style.setProperty('--business-action-height', footer.height + 'px');
      setDecisionVisible(controls.height > 0 && bottom > top && controls.bottom > top && controls.top < bottom);
    };
    const observer = new ResizeObserver(measure);
    for (const target of [pane, form, element, decision, summary]) {
      if (target) observer.observe(target);
    }
    pane.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      pane.removeEventListener('scroll', measure);
      form.style.removeProperty('--business-action-height');
    };
  }, []);
  return <section ref={bar} aria-label="Business Office decision actions" className="business-action-bar">
    {description && <p id="business-decision-explanation" className="business-action-description text-xs leading-5 text-slate-700">{description}</p>}
    <div className="business-action-buttons">{decisionVisible ? children : <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50" onClick={() => { const decision = document.getElementById('business-decision-controls'); decision?.scrollIntoView({ block: 'start' }); decision?.focus({ preventScroll: true }); }}>Go to decision</button>}</div>
  </section>;
}
