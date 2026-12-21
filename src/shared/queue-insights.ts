import { PRStatus, Role } from '@prisma/client';

export interface QueueTiming {
  status: string;
  createdAt: string;
  auditLogs?: { createdAt: string; previousState: string | null; newState: string; actor?: { role: Role } }[];
}
export interface QueueFilterRecord {
  createdAt?: string;
  department?: string;
  status?: string;
}
export interface QueueFilters {
  from: string;
  to: string;
  department: string;
  status: string;
}
export const emptyQueueFilters: QueueFilters = { from: '', to: '', department: '', status: '' };

// Dates in CPATS are interpreted in the institution's Philippine time zone.
export function submittedDay(value?: string): string {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}
export function matchesQueueFilters(record: QueueFilterRecord, filters: QueueFilters): boolean {
  if (filters.from && filters.to && filters.from > filters.to) return false;
  const day = submittedDay(record.createdAt);
  return (!filters.department || record.department === filters.department) &&
    (!filters.status || record.status === filters.status) &&
    (!filters.from || !!day && day >= filters.from) &&
    (!filters.to || !!day && day <= filters.to);
}
function currentStageEntry(record: QueueTiming) {
  return record.auditLogs?.filter(event => event.newState === record.status && event.previousState !== event.newState && Number.isFinite(Date.parse(event.createdAt)))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
}

export function isRequesterResubmission(record: QueueTiming): boolean {
  if (record.status !== PRStatus.Pending_Business_Approval) return false;
  const entry = currentStageEntry(record);
  return entry?.previousState === PRStatus.Returned_for_Correction && entry.actor?.role === Role.Requesting_Office;
}

export function isFiscalResubmission(record: QueueTiming): boolean {
  if (record.status !== PRStatus.Pending_Admin_Approval) return false;
  const entry = currentStageEntry(record);
  return (entry?.previousState === PRStatus.Returned_for_Correction || entry?.previousState === PRStatus.Pending_Business_Revision) && entry.actor?.role === Role.Business_Office;
}

export function currentStageSince(record: QueueTiming): string | undefined {
  if (record.status === PRStatus.Draft || record.status === PRStatus.Declined || record.status === PRStatus.Received_and_Closed) return undefined;
  const entry = currentStageEntry(record);
  // Legacy first-review requests can use their original submission time.
  return entry?.createdAt || (record.status === PRStatus.Pending_Business_Approval && Number.isFinite(Date.parse(record.createdAt)) ? record.createdAt : undefined);
}
export function waitingTimeLabel(record: QueueTiming, now: number): string {
  if (record.status === PRStatus.Received_and_Closed || record.status === PRStatus.Declined) return 'No active waiting time';
  if (record.status === PRStatus.Draft) return 'Draft · not submitted';
  const since = currentStageSince(record);
  if (!since) return 'Stage start not recorded';
  const days = Math.floor(Math.max(0, now - Date.parse(since)) / 86_400_000);
  return `In current stage: ${days === 0 ? 'less than 1 day' : `${days} day${days === 1 ? '' : 's'}`}`;
}

export function orderBusinessTasks<T extends QueueFilterRecord & { id: string; queueDate?: string; timing?: QueueTiming; viewOnly?: boolean }>(
  tasks: T[], oldestFirst: boolean,
): T[] {
  return tasks.map(task => {
    const date = task.queueDate || (task.timing && currentStageSince(task.timing)) || task.createdAt;
    return { task, time: Date.parse(date || '') || 0 };
  }).sort((a, b) => Number(!!a.task.viewOnly) - Number(!!b.task.viewOnly)
    || (oldestFirst ? a.time - b.time : b.time - a.time)
    || a.task.id.localeCompare(b.task.id)).map(row => row.task);
}
