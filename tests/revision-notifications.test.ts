import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as crypto from 'node:crypto';
import ts from 'typescript';
import { EmailOutboxStatus, PRStatus, Role } from '@prisma/client';
import * as policy from '../src/shared/online-purchase';
import { TRACK_REQUESTS_PATH } from '../src/shared/notification-destinations';


import { revisionLabel } from '../src/shared/revision-label';

const business = '/dashboard/pr/evaluate-business?prId=request';
const admin = '/dashboard/pr/approve-admin?prId=request';
const requester = TRACK_REQUESTS_PATH + '?prId=request&auditLogId=event';
const revision = PRStatus.Pending_Business_Revision;
const returned = PRStatus.Returned_for_Correction;
const fiscal = PRStatus.Pending_Business_Approval;
const executive = PRStatus.Pending_Admin_Approval;

const scenarios = [
  [Role.Admin_Office, executive, revision, [business], 'Admin returned'],
  [Role.Business_Office, revision, executive, [admin, requester], 'Revised fiscal evaluation'],
  [Role.Business_Office, revision, returned, [requester], 'Corrections requested after Admin review'],
  [Role.Requesting_Office, returned, fiscal, [business], 'Corrected request'],
  [Role.Business_Office, fiscal, returned, [requester], 'Business Office returned'],
  [Role.Admin_Office, executive, PRStatus.Declined, [business, requester], 'Admin Office declined'],
  [Role.Admin_Office, executive, returned, [business, requester], 'Admin Office returned'],
] as const;

for (const [role, previousState, newState, paths, title] of scenarios) {
  test('decision alerts ' + previousState + ' to ' + newState, async () => {
    const created: { title: string; actionPath: string; sourceAuditLogId: string }[] = [];
    const prisma = {
      auditLog: { findUnique: async () => ({ id: 'event', prId: 'request', previousState, newState, actor: { role },
        purchaseRequest: { departmentId: 'own', department: { name: 'Lab' } } }) },
      user: { findMany: async ({ where }: { where: { OR: {role: Role; departmentId?: string}[] } }) => {
        return where.OR.map(filter => {
          if (filter.role === Role.Requesting_Office) assert.equal(filter.departmentId, 'own');
          return { id: filter.role, role: filter.role, notificationPreference: null };
        });
      } },
      notification: { upsert: async ({ create }: { create: typeof created[number] }) => {
        created.push(create); return { id: 'notice' };
      } },
      emailOutbox: { findMany: async () => [] },
    };
    const modules: Record<string, unknown> = {
      crypto, '@prisma/client': { EmailOutboxStatus, Role, PRStatus }, '@/shared/prisma': { prisma }, '@/shared/online-purchase': policy,
      '@/shared/notification-destinations': { TRACK_REQUESTS_PATH },
      '@/shared/email': { getEmailDeliveryMode: () => 'log', sendEmail: () => { throw new Error('No live mail allowed'); } },
    };
    const exports: { dispatchNotificationForAuditLog?: (id: string) => Promise<void> } = {};
    const failures: unknown[] = [];
    vm.runInNewContext(ts.transpileModule(readFileSync('src/shared/notifications.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
      exports, process: { env: {} }, console: { error: (...details: unknown[]) => failures.push(details) }, require: (name: string) => { assert.ok(name in modules, name); return modules[name]; },
    });
    await exports.dispatchNotificationForAuditLog!('event');
    assert.deepEqual(failures, []);

    assert.deepEqual(created.map(n => n.actionPath).sort(), [...paths].sort());
    assert.ok(created.some(n => n.title.startsWith(title)));
    assert.ok(created.every(n => n.sourceAuditLogId === 'event'));
    if (newState === revision || previousState === revision) assert.ok(revisionLabel({ previousState, newState }));
  });
}
