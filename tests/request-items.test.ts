import { describeItem, summarizeItems } from '../src/shared/requisition-item-presentation';
import { normalizeReportItems } from '../src/shared/monthly-report';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmCategory, draftItem, parseStoredItems, restoreItem, submittedItem } from '../src/components/requesting/request-items';
import { LEGACY_CATEGORIES, OTHER, RequestDraftPayloadSchema } from '../src/validation/request-draft.schema';
import { StandardPRSchema } from '../src/validation/pr.schema';
import { RequestTemplatePayloadSchema } from '../src/validation/request-template.schema';

test('prefill keeps separate specifications without duplicating existing descriptions', () => {
  const [monitor, desk, chair] = parseStoredItems([
    { itemName: 'Monitor', specifications: 'Matte display', quantity: 2 },
    { itemName: 'Desk', specs: 'Oak', quantity: 1 },
    { itemName: 'Chair, padded', specifications: 'padded', quantity: 1 },
  ]);
  assert.deepEqual([monitor.name, monitor.specs, monitor.quantity], ['Monitor', 'Matte display', 2]);
  assert.equal(desk.specs, 'Oak');
  assert.equal(chair.specs, '');
});

test('old categories retain quantities and entire free text', () => {
  for (const [category, label] of LEGACY_CATEGORIES) {
    const specs = 'Device, model - blue\nExtra notes';
    const [row] = parseStoredItems([{ itemName: category + ' - ' + specs, quantity: 3 }]);
    assert.equal(row.category, label);
    assert.equal(row.specs, specs);
    assert.equal(submittedItem(row).itemName, label + ' - ' + specs);
    assert.equal(restoreItem({ category, specs, quantity: 3 }, row.id).category, label);
    assert.equal(row.quantity, 3);
  }
});

test('custom category, name and specs survive submission without delimiter guessing', () => {
  const items = [submittedItem({ id: '1', category: OTHER, ...confirmCategory('  Lab - equipment '),
    name: 'Lens, type - C', specs: '25 mm\nCoated', quantity: 2 })];
  const payload = { items, justification: 'Needed for classes' };
  const stored = StandardPRSchema.parse(JSON.parse(JSON.stringify(payload)));
  const [row] = parseStoredItems(stored.items);
  assert.equal(row.name, 'Lens, type - C');
  assert.equal(row.customCategory, 'Lab - equipment');
  assert.equal(row.specs, '25 mm\nCoated');
  assert.equal(row.quantity, 2);
  items[0].itemName = 'different';
  assert.equal(StandardPRSchema.safeParse(payload).success, false);
});

test('draft preserves edits and prior selection, template requires confirmation but specs are optional', () => {
  assert.equal(confirmCategory('   '), undefined);
  assert.equal(confirmCategory(' peripherals ')?.category, 'Peripherals');
  const item = draftItem({ id: '1', name: 'Desk', category: OTHER, customCategory: 'Furniture',
    editingCategory: 'Office furniture', specs: '', quantity: 1 });
  const [draft] = RequestDraftPayloadSchema.shape.items.parse([item]);
  assert.equal(draft.editingCategory, 'Office furniture');
  assert.equal(draft.customCategory, 'Furniture');
  const template = { items: [draft], justification: '' };
  assert.equal(RequestTemplatePayloadSchema.safeParse(template).success, false);
  delete draft.editingCategory;
  assert.equal(RequestTemplatePayloadSchema.safeParse(template).success, true);
});

test('review, PO, reports and receiving use explicit category and preserve punctuation', () => {
  const item = submittedItem({ id: '1', category: OTHER, customCategory: 'Optics - Lab',
    name: 'Lens, C - II', specs: 'Glass, 5 mm', quantity: 3 });
  const [report] = normalizeReportItems([item]);
  for (const row of [item, report]) {
    const view = describeItem(row.itemName, row.details);
    assert.equal(view.category, 'Optics - Lab');
    assert.equal(view.shortName, 'Lens, C - II');
    assert.equal(view.specifications, 'Glass, 5 mm');
    assert.equal(summarizeItems([row]).title, 'Lens, C - II \u00d7 3');
  }
  assert.equal(describeItem('Peripherals (Mouse, Keyboard, Webcam) - Mouse').category, 'Peripherals');
});

test('invalid custom and pending categories cannot be submitted or saved as templates', () => {
  for (const fields of [{ category: OTHER }, { category: 'Unsupported' },
    { category: 'Peripherals', customCategory: 'Lab' }, { category: OTHER, customCategory: '   ' },
    { category: OTHER, customCategory: 'x'.repeat(101) }, { category: OTHER, customCategory: 'peripherals' },
    { category: 'Peripherals', editingCategory: 'Pending' }, { category: 'Peripherals', name: '  ' }]) {
    const details = { name: 'Mouse', specs: '', ...fields };
    const payload = { justification: 'Needed for classes', items: [{ ...details, quantity: 1 }] };
    assert.equal(RequestTemplatePayloadSchema.safeParse(payload).success, false);
    assert.equal(StandardPRSchema.safeParse({ ...payload, items: [{ details, itemName: fields.category + ' - Mouse', quantity: 1 }] }).success, false);
  }
});
