import { z } from 'zod';

export const LEGACY_CATEGORIES = new Map([
  ['Cables & Connectors (HDMI, VGA, LAN)', 'Cables & Connectors'],
  ['Peripherals (Mouse, Keyboard, Webcam)', 'Peripherals'],
  ['Networking Equipment (Switches, Routers)', 'Networking Equipment'],
]);

// Retain the saved identifier for drafts created before custom labels existed.
export const OTHER = 'Other / Custom Item';
export const REQUEST_ITEM_CATEGORIES = [
  'Monitors & Displays',
  'Cables & Connectors',
  'Desktop Computers & Laptops',
  'Peripherals',
  'Printers, Scanners & Consumables',
  'Networking Equipment',
  'Office Supplies & Stationery',
  OTHER,
] as const;

export const customLabel = 'Other / Custom Category';

export function confirmCategory(value: string) {
  const label = value.trim();
  if (!label || label.length > 100 || label.toLowerCase() === customLabel.toLowerCase()) return;
  const match = [...REQUEST_ITEM_CATEGORIES, ...LEGACY_CATEGORIES.keys()].find(c => c.toLowerCase() === label.toLowerCase());
  if (match === OTHER) return;
  return { category: match ? LEGACY_CATEGORIES.get(match) ?? match : OTHER,
    customCategory: match ? undefined : label, editingCategory: undefined };
}

export function validCategory(item: { category: string; customCategory?: string; legacyUncategorized?: boolean }) {
  if (item.legacyUncategorized) return item.category === OTHER && item.customCategory === undefined;
  if (item.category === OTHER) return !!item.customCategory && confirmCategory(item.customCategory)?.customCategory === item.customCategory;
  return item.customCategory === undefined && REQUEST_ITEM_CATEGORIES.some(value => value === item.category);
}

// Structural limits for unfinished forms; final submission uses StandardPRSchema.
export const RequestDraftPayloadSchema = z.object({
  items: z.array(z.object({
    category: z.string().max(200).refine((value) => REQUEST_ITEM_CATEGORIES.some((category) => category === (LEGACY_CATEGORIES.get(value) ?? value)), 'Choose a supported item category.'),
    name: z.string().optional(),
    legacyUncategorized: z.literal(true).optional(),
    customCategory: z.string().trim().min(1).max(100).optional(),
    editingCategory: z.string().max(100).optional(),
    specs: z.string().max(20000),
    quantity: z.number().nonnegative().max(2147483647),
  }).refine(item => item.name === undefined
    ? item.customCategory === undefined && !item.legacyUncategorized
    : validCategory({ ...item, category: LEGACY_CATEGORIES.get(item.category) ?? item.category }),
  'Choose or confirm a valid category.')).min(1).max(200),
  justification: z.string().max(50000),
  isDirectPoBypass: z.boolean(),
  adminProofFilePath: z.string().max(2000),
  attachedFileName: z.string().max(1000).nullable(),
  attachedFileSize: z.number().int().nonnegative().nullable(),
  attachedFileIsImage: z.boolean(),
});

export type RequestDraftPayload = z.infer<typeof RequestDraftPayloadSchema>;
export const DraftIdSchema = z.string().uuid();
export const SaveRequestDraftSchema = z.object({ payload: RequestDraftPayloadSchema });
export const RemoveRequestDraftSchema = z.object({
  id: DraftIdSchema,
  version: z.number().int().positive(),
});
export const UpdateRequestDraftSchema = SaveRequestDraftSchema.extend({
  id: DraftIdSchema,
  version: z.number().int().positive(),
});
export const SubmitRequestDraftSchema = z.object({
  draftId: DraftIdSchema,
  draftVersion: z.number().int().positive(),
});
