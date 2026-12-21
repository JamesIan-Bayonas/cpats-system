import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchesRequest, orderRequests, requestReferences } from '../src/app/dashboard/pr/track/request-list';

const monitor = {
  id: 'QA-01', createdAt: '2026-11-20T08:00:00Z', updatedAt: '2026-12-13T08:00:00Z',
  justification: 'Computer laboratory',
  itemsPayload: [{ itemName: 'Monitor', quantity: 2 }, { itemName: 'Docking station', quantity: 1 }],
};
const keyboard = { ...monitor, id: 'QA-02', createdAt: '2026-12-11T08:00:00Z', updatedAt: '2026-12-12T08:00:00Z' };

test('activity and filing order are independent and leave the source intact', () => {
  const source = Object.freeze([keyboard, monitor]);
  assert.deepEqual(orderRequests(source, 'updated'), [monitor, keyboard]);
  assert.deepEqual(orderRequests(source, 'newest'), [keyboard, monitor]);
  assert.deepEqual(orderRequests(source, 'oldest'), [monitor, keyboard]);
  assert.equal(source[0], keyboard);
});

test('equal times use a stable reference order before pagination', () => {
  const rows = Array.from({length: 12}, (_, i) => ({ ...monitor, id: String(12 - i).padStart(2, '0') }));
  for (const sort of ['updated', 'newest', 'oldest'] as const) {
    const sorted = orderRequests(rows, sort);
    assert.deepEqual(sorted.slice(10).map(row => row.id), ['11', '12']);
    assert.deepEqual(sorted, orderRequests([...rows].reverse(), sort));
  }
});

test('search matches later items, legacy payloads, quantities, IDs and reasons', () => {
  for (const term of [' DOCKING station ', 'qa-01', 'LABORATORY', 'monitor (x2)', '']) {
    assert.ok(matchesRequest(monitor, term));
  }
  const legacy = { ...monitor, itemsPayload: JSON.stringify([null, { name: 'Desk', qty: 3 }]) };
  assert.ok(matchesRequest(legacy, 'desk (x3)'));
  assert.equal(matchesRequest({ ...monitor, itemsPayload: 'broken JSON' }, 'monitor'), false);
  assert.equal(matchesRequest({ ...monitor, itemsPayload: null }, 'laboratory'), true);
  assert.equal(matchesRequest(monitor, 'unrelated'), false);
});

test('notification references stay searchable and duplicate prefixes resolve across pages', () => {
  const rows = Array.from({ length: 11 }, (_, index) => ({
    ...monitor,
    id: '12345678-1234-4234-8234-' + String(index).padStart(12, '0'),
  }));
  const unique = { ...keyboard, id: 'abcde123-1234-4234-8234-000000000001' };
  const referenceFor = requestReferences([...rows, unique]);
  assert.equal(referenceFor(unique.id), 'PR-ABCDE123');
  assert.ok(matchesRequest(unique, 'pr-abcde123'));
  assert.equal(referenceFor(rows[0].id), rows[0].id);
  assert.equal(referenceFor(rows[10].id), rows[10].id);
  assert.equal(rows.filter(row => matchesRequest(row, 'PR-12345678')).length, 11);
  assert.deepEqual(rows.filter(row => matchesRequest(row, rows[10].id)), [rows[10]]);
});
