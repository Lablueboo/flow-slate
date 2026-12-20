import { z } from 'zod';
import { DEFINITION_ISSUES, type InspectionResult } from '../core/definition.js';
import { TRANSPORT_ERRORS } from './protocol.js';

// These are small local API DTOs, NOT schemas for Microsoft flow documents.
export const inspectionSchema: z.ZodType<InspectionResult> = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      summary: z
        .object({
          triggers: z.number().int().nonnegative(),
          actions: z.number().int().nonnegative(),
        })
        .strict(),
    })
    .strict(),
  z.object({ ok: z.literal(false), issue: z.enum(DEFINITION_ISSUES) }).strict(),
]);
export const errorSchema = z.object({ error: z.enum(TRANSPORT_ERRORS) }).strict();
export const portSchema = z.coerce.number().int().min(0).max(65535);
