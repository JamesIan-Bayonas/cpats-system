import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';
import { PRStatus, Role } from '@prisma/client';
import * as clearance from '../src/shared/clearance-read';
import { QueueFetchSchema } from '../src/validation/queue.schema';

const { clearanceVersion, clearanceVersions, unreadClearances } = clearance;
const requestId = '11111111-1111-4111-8111-111111111111';
function fixture() {
  return [requestId, 'arduino', 'webcam'].map(id => ({
    id, status: PRStatus.Awaiting_Check_Issuance,
    purchaseOrders: [{ id: 'po-' + id, isCheckIssued: false, onlinePurchase: { revision: 1, stage: 'AWAITING_BO' } }],
  }));
}

test('issued, view-only and unsubmitted orders do not add dots', () => {
  const po = fixture()[0].purchaseOrders[0];
  assert.equal(clearanceVersion({ ...po, isCheckIssued: true }), null);
  assert.equal(clearanceVersion({ ...po, onlinePurchase: null, purchaseMethod: 'ONLINE_CASH' }), null);
  assert.ok(clearanceVersion({ ...po, onlinePurchase: null, purchaseMethod: null }));
  for (const stage of ['RETURNED', 'AWAITING_ADMIN', 'CHECK_RELEASED', 'ORDERED']) {
    assert.equal(clearanceVersion({ ...po, onlinePurchase: { stage, revision: 1 } }), null);
  }
});

test('one dot per request, fresh on revision or check authorization', () => {
  const rows = fixture();
  const po = rows[0].purchaseOrders[0];
  rows[0].purchaseOrders.push({ ...po, id: 'second' });
  const reads = [{ requestId, version: clearanceVersion(po)! }];
  assert.equal(unreadClearances(clearanceVersions(rows), reads).size, 2);
  po.onlinePurchase.revision++;
  assert.equal(unreadClearances(clearanceVersions(rows), reads).size, 3);
  reads.push({ requestId, version: clearanceVersion(po)! });
  po.onlinePurchase.stage = 'AUTHORIZED';
  assert.equal(unreadClearances(clearanceVersions(rows), reads).size, 3);
});

test('queue, badge and read handler agree across users, duplicates, failures and stale views', async () => {
  const rows = fixture();
  let userId = 'one';
  let offline = false;
  let missingTable = false;
  type Receipt = { userId: string; requestId: string; version: string };
  const receipts: Receipt[] = [];
  const prisma = {
    purchaseRequest: {
      findMany: async () => rows,
      findFirst: async ({ where }: { where: { id: string; status: PRStatus } }) =>
        rows.find(row => row.id === where.id && row.status === where.status),
    },
    clearanceRead: {
      findMany: async ({ where }: { where: { userId: string } }) => {
        if (missingTable) throw Object.assign(new Error(), { code: 'P2021' });
        if (offline) throw Error();
        return receipts.filter(r => r.userId === where.userId);
      },
      createMany: async ({ data, skipDuplicates }: { data: Receipt[]; skipDuplicates: boolean }) => {
        assert.ok(skipDuplicates);
        if (offline) throw Error();
        receipts.push(...data);
      },
    },
  };
  const modules: Record<string, unknown> = {
    '@/shared/receiving-forms': {}, '@/shared/clearance-read': clearance, zod: { z },
    '@prisma/client': { Role, PRStatus }, '@/shared/prisma': { prisma }, '@/validation/queue.schema': { QueueFetchSchema },
    'next/server': { NextResponse: { json: (body: unknown, options?: { status: number }) => ({ body, status: options?.status ?? 200 }) } },
    '@/shared/rbac': { authorizeRequest: async (_: unknown, role: Role | Role[]) => {
      if (!Array.isArray(role)) assert.equal(role, Role.Business_Office);
      return userId ? { success: true, user: { id: userId, role: Role.Business_Office } } : { success: false, response: { status: 401 } };
    } },
  };
  function route(path: string) {
    const code = ts.transpileModule(readFileSync('src/app/api/' + path + '/route.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    const exports: { POST?: (request: unknown) => Promise<{ status: number; body: { data: { unreadVersion: string | null }[]; count: number; readsUnavailable?: boolean; readsSetupRequired?: boolean } }> } = {};
    vm.runInNewContext(code, { exports, Error, require: (name: string) => modules[name], console });
    return (body: unknown) => exports.POST!({ json: async () => body });
  }
  const read = route('po/release-check/read'), queue = route('pr/queue');
  const load = async (clearanceCountOnly = false) => (await queue({ role: Role.Business_Office, clearanceUnread: true, clearanceCountOnly })).body;
  assert.equal((await load(true)).count, 3);
  const input = { requestId, version: (await load()).data[0].unreadVersion };
  assert.equal((await read({ ...input, userId: 'two' })).status, 422);
  assert.equal((await read(input)).status, 200);
  assert.equal((await read(input)).status, 200);
  assert.equal((await load(true)).count, 2);
  assert.equal((await load()).data[0].unreadVersion, null);
  userId = 'two';
  assert.equal((await load(true)).count, 3);
  offline = true;
  assert.equal((await read(input)).status, 503);
  const unavailable = await load();
  assert.equal(unavailable.readsUnavailable, true);
  assert.equal(unavailable.readsSetupRequired, false);
  missingTable = true;
  const setup = await load();
  assert.equal(setup.readsSetupRequired, true);
  assert.equal(setup.data.length, 3);
  missingTable = false;
  offline = false;
  userId = 'one';
  rows[0].purchaseOrders[0].onlinePurchase.revision++;
  assert.equal((await read(input)).status, 409);
  assert.equal((await load(true)).count, 3);
  userId = '';
  assert.equal((await read(input)).status, 401);
});
