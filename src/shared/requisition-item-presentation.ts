import { ItemDetailsSchema, itemDescription } from '../validation/pr.schema';
import { OTHER, LEGACY_CATEGORIES, REQUEST_ITEM_CATEGORIES } from '@/validation/request-draft.schema';

export function describeItem(itemName: string | undefined, details?: unknown) {
  const savedName = itemName?.trim() || '';
  if (details) {
    const parsed = ItemDetailsSchema.safeParse(details);
    if (parsed.success && itemDescription(parsed.data) === savedName) {
      const { category, customCategory, name, specs } = parsed.data;
      return { shortName: name, category: customCategory ?? (category === OTHER ? undefined : category),
        specifications: specs, savedName, structured: true };
    }
  }
  const prefix = [...REQUEST_ITEM_CATEGORIES, ...LEGACY_CATEGORIES.keys()].find((category) =>
    savedName === category || savedName.startsWith(`${category} - `) || savedName.startsWith(`${category} — `)
  );
  let category: string | undefined = prefix;
  let description = prefix ? savedName.slice(prefix.length).replace(/^ (?:-|—) /, '') : savedName;

  // Demo imports can put a second category after the outer em-dash prefix.
  if (prefix && savedName.startsWith(`${prefix} — `)) {
    const innerSeparator = description.indexOf(' - ');
    if (innerSeparator > 0) {
      category = description.slice(0, innerSeparator).trim();
      description = description.slice(innerSeparator + 3);
    }
  }

  const name = description.split(/[,\r\n]/, 1)[0].trim() || 'Item Requisition';
  const shortName = name.length > 80 ? `${name.slice(0, 79).trimEnd()}…` : name;
  const specifications = name.length > 80 ? description : description.slice(name.length).replace(/^[,\s]+/, '');
  return { shortName, category: category ? LEGACY_CATEGORIES.get(category) ?? category : undefined, specifications, savedName };
}

export function summarizeItems(itemsPayload: unknown): { title: string; category?: string; savedName?: string } {
  let items = itemsPayload;
  if (typeof items === 'string') {
    try { items = JSON.parse(items); } catch { items = undefined; }
  }
  if (!Array.isArray(items) || items.length === 0) return { title: 'Purchase Requisition' };
  const [first, ...remaining] = items;
  const itemName = typeof first?.itemName === 'string' ? first.itemName : first?.name;
  const { shortName, category, savedName } = describeItem(typeof itemName === 'string' ? itemName : undefined, first?.details);
  const quantity = first?.quantity || first?.qty || 1;
  const additional = remaining.length ? ` +${remaining.length} more item${remaining.length === 1 ? '' : 's'}` : '';
  return { title: `${shortName} × ${quantity}${additional}`, category, savedName };
}
