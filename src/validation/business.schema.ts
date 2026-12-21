// src/validation/business.schema.ts
import { z } from 'zod';

export const BusinessEvaluationSchema = z.object({
  prId: z.string().uuid("Invalid format. Purchase request tracking identifier must be a valid UUIDv4."),
  action: z.enum(['APPROVE', 'RETURN_FOR_CORRECTION'], {
    message: "Business Office can approve or return a request for correction."
  }),
  revisionId: z.string().uuid().optional(),
  remarks: z.string().trim().min(5, "Audit compliance requires remarks to be at least 5 characters long to preserve trail transparency."),
});

export type BusinessEvaluationInput = z.infer<typeof BusinessEvaluationSchema>;
