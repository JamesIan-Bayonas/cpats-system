import * as clearanceRead from '../src/shared/clearance-read';
import { receiptChoices, receiptState, blankReceivingForm, blankFormItem } from '../src/shared/receiving-forms';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { Role, PRStatus } from '@prisma/client';
import { QueueFetchSchema } from '../src/validation/queue.schema';

function handler(user: { role: Role; departmentId: string } | null) {
  const reads: { model: string; query: Record<string, unknown> }[] = [];
  const prisma = Object.fromEntries(['purchaseRequest', 'purchaseOrder'].map(model => [model, { count: async (query: Record<string, unknown>) => { reads.push({ model, query }); return 4; }, findMany: async (query: Record<string, unknown>) => { reads.push({ model, query }); return []; } }]));
  const modules: Record<string, unknown> = {
    '@/shared/clearance-read': clearanceRead,
    '@/shared/receiving-forms': { receiptChoices },
    '@prisma/client': { Role, PRStatus }, '@/shared/prisma': { prisma }, '@/validation/queue.schema': { QueueFetchSchema },
    'next/server': { NextResponse: { json: (body: unknown, options: { status: number }) => ({ body, status: options.status }) } },
    '@/shared/rbac': { authorizeRequest: async () => user ? { success: true, user } : { success: false, response: { status: 401 } } },
  };
  const exports: { POST?: (request: { json: () => Promise<unknown> }) => Promise<{ status: number }> } = {};
  const code = ts.transpileModule(readFileSync('src/app/api/pr/queue/route.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports, require: (name: string) => { if (!(name in modules)) throw Error(`Unexpected dependency ${name}`); return modules[name]; }, console });
  return { reads, call: (body: unknown) => exports.POST!({ json: async () => body }) };
}
test('filters cannot broaden requester department scope or switch to another office queue', async () => {
  const route = handler({ role: Role.Requesting_Office, departmentId: '11111111-1111-4111-8111-111111111111' });
  assert.equal((await route.call({ role: Role.Requesting_Office, departmentId: '22222222-2222-4222-8222-222222222222' })).status, 403);
  assert.equal((await route.call({ role: Role.Admin_Office })).status, 403);
  assert.equal(route.reads.length, 0);
  assert.equal((await route.call({ role: Role.Requesting_Office })).status, 200);
  assert.equal(JSON.stringify(route.reads[0].query.where), JSON.stringify({ departmentId: '11111111-1111-4111-8111-111111111111' }));
});
test('Purchasing can reload saved online POs separately from the approved-only queue', async () => {
  const route = handler({ role: Role.Purchasing_Office, departmentId: 'fixture' });
  const result = await route.call({ role: Role.Purchasing_Office });
  assert.equal(result.status, 200);
  assert.match(JSON.stringify(result), /"pendingOnlineCheckouts":\[\]/);
  assert.equal(JSON.stringify(route.reads[0].query.where), JSON.stringify({ status: PRStatus.Approved_Awaiting_PO }));
  assert.match(JSON.stringify(route.reads[0].query.include), /auditLogs.*createdAt.*previousState.*newState/);
  assert.equal(route.reads[1].model, 'purchaseOrder');
  assert.equal(JSON.stringify(route.reads[1].query.where), JSON.stringify({
    purchaseMethod: 'ONLINE_CASH', isCheckIssued: false, onlinePurchase: { is: null },
    purchaseRequest: { status: PRStatus.Awaiting_Check_Issuance },
  }));
});

test('Financial Clearance gates both the request list and its POs on checkout submission', async () => {
  const route = handler({ role: Role.Business_Office, departmentId: 'fixture' });
  assert.equal((await route.call({ role: Role.Business_Office })).status, 200);
  const query = route.reads[0].query;
  const eligibleOrders = { OR: [
    { purchaseMethod: null }, { purchaseMethod: { not: 'ONLINE_CASH' } }, { onlinePurchase: { isNot: null } },
  ] };
  assert.equal(JSON.stringify(query.where), JSON.stringify({ OR: [
    { status: { in: [PRStatus.Pending_Business_Approval, PRStatus.Returned_for_Correction, PRStatus.Pending_Business_Revision] } },
    { status: PRStatus.Awaiting_Check_Issuance, purchaseOrders: { some: eligibleOrders } },
  ] }));
  assert.equal(JSON.stringify((query.include as { purchaseOrders: { where: unknown } }).purchaseOrders.where), JSON.stringify(eligibleOrders));
});
test('Receiving timestamps retain readiness and no-prior-inspection eligibility', async () => {
  const route = handler({ role: Role.Receiving_Custodian, departmentId: 'fixture' });
  assert.equal((await route.call({ role: Role.Receiving_Custodian })).status, 200);
  assert.equal(route.reads[0].model, 'purchaseOrder');
  assert.equal(JSON.stringify(route.reads[0].query.where), JSON.stringify({ purchaseRequest: { status: PRStatus.Ready_for_Purchase }, receivingReports: { none: {} } }));
  assert.match(JSON.stringify(route.reads[0].query.include), /auditLogs.*createdAt.*previousState.*newState/);
});
test('guests cannot read queue data', async () => {
  const route = handler(null);
  assert.equal((await route.call({ role: Role.Receiving_Custodian })).status, 401);
  assert.equal(route.reads.length, 0);
});

test('receiving counts require complete current revisions and an MR decision', () => {
  const payload = { ...blankReceivingForm(), date: '2026-12-13', number: '1', items: [{
    ...blankFormItem(), quantity: '1', invoiceQuantity: '1', receivedQuantity: '1', unit: 'pc', description: 'Laptop',
  }] };
  const rr = { kind: 'RR', version: 1, revisions: [{ id: 'a', version: 1, payload }] };
  const mr = { kind: 'MR', version: 1, revisions: [{ id: 'b', version: 1, payload }] };
  assert.equal(receiptState(receiptChoices([rr])).ready, false);
  assert.equal(receiptState(receiptChoices([rr]), { rr: 'a', mr: 'NOT_REQUIRED' }).ready, true);
  assert.equal(receiptState(receiptChoices([rr, mr])).ready, true);
  assert.equal(receiptState(receiptChoices([{ ...rr, version: 2 }, mr])).ready, false);
  assert.equal(receiptState(receiptChoices([rr, { ...mr, revisions: [{ ...mr.revisions[0], payload: blankReceivingForm() }] }])).ready, false);
  const multiple = receiptChoices([rr, mr, { ...mr, revisions: [{ ...mr.revisions[0], id: 'c' }] }]);
  assert.equal(receiptState(multiple).ready, false);
  assert.equal(receiptState(multiple, { rr: 'a', mr: 'c' }).ready, true);
  assert.equal(receiptState(multiple, { rr: 'a', mr: 'old' }).ready, false);
});

test('clearance badge counts only actionable requests for Business Office', async () => {
  const body = { role: Role.Business_Office, clearanceCountOnly: true };
  for (const role of [Role.Requesting_Office, Role.Global_Auditor, Role.Admin_Office]) {
    const route = handler({ role, departmentId: 'test' });
    assert.equal((await route.call(body)).status, 403);
    assert.equal(route.reads.length, 0);
  }
  const route = handler({ role: Role.Business_Office, departmentId: 'test' });
  const result = await route.call(body);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { status: 200, body: { success: true, count: 4 } });
  const query = JSON.stringify(route.reads[0].query);
  assert.match(query, /Awaiting_Check_Issuance.*isCheckIssued":false.*ONLINE_CASH.*AWAITING_BO.*AUTHORIZED/);
  assert.doesNotMatch(query, /AWAITING_ADMIN|RETURNED|Pending_Business_Approval/);
});
