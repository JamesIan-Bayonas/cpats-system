// src/validation/pr.schema.ts
import { z } from 'zod';
import { OTHER, validCategory } from './request-draft.schema';

export const ItemDetailsSchema = z.object({
  legacyUncategorized: z.literal(true).optional(),
  category: z.string().trim().min(1).max(200),
  customCategory: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1),
  specs: z.string(),
  editingCategory: z.never().optional(),
}).refine(validCategory, 'Choose or confirm a valid category.');

export function itemDescription(details: z.infer<typeof ItemDetailsSchema>) {
  const category = details.customCategory ?? (details.category === OTHER ? '' : details.category);
  if (details.name === category) return [category, details.specs.trim()].filter(Boolean).join(' - ');
  return [category, [details.name, details.specs.trim()].filter(Boolean).join(', ')].filter(Boolean).join(' - ');
}

// Validate individual item lines inside the request payload
const PurchaseItemSchema = z.object({
  details: ItemDetailsSchema.optional(),
  itemName: z.string().refine(value => !!value.trim(), "Enter an item name.").min(2, "Item name must be descriptive."),
  quantity: z.number().int().positive("Quantity must be a positive integer."),
  unitPrice: z.number().positive("Unit price must be greater than zero.").optional(),
}).refine(item => !item.details || item.itemName === itemDescription(item.details), {
  path: ['itemName'], message: 'Item description does not match the supplied details.',
});

// The master schema for creating a new Purchase Request
export const StandardPRSchema = z.object({
  justification: z.string().min(10, "Please provide a more robust justification note."),
  items: z.array(PurchaseItemSchema).min(1, "A purchase request must contain at least one item."),
});
