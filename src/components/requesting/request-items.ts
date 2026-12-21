import { LEGACY_CATEGORIES, OTHER, REQUEST_ITEM_CATEGORIES, type RequestDraftPayload } from '../../validation/request-draft.schema';
import { itemDescription, ItemDetailsSchema } from '../../validation/pr.schema';

type DraftItem = RequestDraftPayload['items'][number];
export type PurchaseItemState = DraftItem & { id: string; name: string };
export const ITEM_CATEGORIES: readonly string[] = REQUEST_ITEM_CATEGORIES;
export { customLabel, confirmCategory } from '../../validation/request-draft.schema';

export function restoreItem(item: DraftItem, id: string): PurchaseItemState {
  const category = LEGACY_CATEGORIES.get(item.category) ?? item.category;
  if (item.name !== undefined) return { ...item, id, category, name: item.name };
  // Legacy descriptions are free text. Never guess a split at commas or line breaks.
  if (category === OTHER) return { ...item, id, category, legacyUncategorized: true, name: item.specs, specs: '' };
  return { ...item, id, category, name: category };
}

export function parseStoredItems(payload: unknown): PurchaseItemState[] {
  if (!Array.isArray(payload)) return [];
  return payload.flatMap((entry, index) => {
    const saved = typeof entry?.itemName === 'string' ? entry.itemName.trim() : '';
    if (!saved) return [];
    const id = 'returned-item-' + (index + 1);
    const qty = Number(entry.quantity);
    const quantity = Number.isInteger(qty) && qty > 0 ? qty : 1;
    const raw = entry.details;
    const parsed = ItemDetailsSchema.safeParse(raw?.category === OTHER && !raw.customCategory
      ? { ...raw, legacyUncategorized: true } : raw);
    if (parsed.success && ITEM_CATEGORIES.includes(parsed.data.category) && itemDescription(parsed.data) === saved) {
      return [{ ...parsed.data, id, quantity }];
    }
    const prefix = saved.split(/ (?:-|\u2014) /, 1)[0];
    const category = LEGACY_CATEGORIES.get(prefix) ?? prefix;
    const known = ITEM_CATEGORIES.includes(category) && category !== OTHER;
    const restored = restoreItem({
      category: known ? category : OTHER, quantity,
      specs: known ? saved.slice(prefix.length + 3) : saved,
    }, id);
    // Older records can store specifications separately from the free-text label.
    const separate = typeof entry.specifications === 'string' ? entry.specifications : entry.specs;
    const spec = typeof separate === 'string' ? separate.trim() : '';
    if (spec && spec !== saved && spec !== restored.specs.trim() && !saved.endsWith(', ' + spec)) {
      restored.specs = [restored.specs, separate].filter(Boolean).join('\n');
    }
    return [restored];
  });
}

export function draftItem({ category, legacyUncategorized, customCategory, editingCategory, name, specs, quantity }: PurchaseItemState): DraftItem {
  return { category, name, legacyUncategorized, customCategory, editingCategory, specs, quantity };
}

export function submittedItem({ category, legacyUncategorized, customCategory, name, specs, quantity }: PurchaseItemState) {
  const details = { category, legacyUncategorized, customCategory, name: name.trim(), specs };
  return { itemName: itemDescription(details), details, quantity };
}
