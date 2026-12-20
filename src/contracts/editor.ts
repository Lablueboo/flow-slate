import { z } from 'zod';
import { flowSchema, guidSchema } from './browsing.js';
export const documentSchema = z
  .object({
    sessionId: guidSchema,
    name: z.string(),
    state: flowSchema.shape.state.optional(),
    modifiedOn: flowSchema.shape.modifiedOn.optional(),
    text: z.string(),
    pendingText: z.string().nullable(),
    provider: z.literal('flowrp').optional(),
    shared: z.boolean().optional(),
    capability: z.enum(['writable', 'draft', 'protected', 'local']),
  })
  .strict();
export type FlowDocument = z.infer<typeof documentSchema>;
export const loadDocumentSchema = z
  .object({
    account: z.string().min(1),
    environmentId: z.string().min(1),
    flowId: z.string().min(1),
  })
  .strict();
export const uploadSchema = z
  .object({ account: z.string().min(1), sessionId: guidSchema, text: z.string() })
  .strict();
export const reconcileSchema = uploadSchema
  .omit({ text: true })
  .extend({ acknowledgeUnchanged: z.literal(true).optional() });
export const definitionErrorCode = z.enum([
  'InvalidTemplate',
  'InvalidOpenApiFlow',
  'InvalidWorkflowRunActionName',
  'InvalidWorkflowTriggerName',
  'OpenApiOperationParameterValidationFailed',
  'WorkflowOperationParametersExtraParameter',
  'WorkflowOperationParametersMissingParameter',
]);
const rejectionSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('definition'),
      code: definitionErrorCode,
      action: z.string().optional(),
      parameter: z.string().optional(),
    })
    .strict(),
  z.object({ kind: z.enum(['auth', 'permission', 'missing', 'conflict', 'other']) }).strict(),
]);
export type UploadRejection = z.infer<typeof rejectionSchema>;
export function canReportUnconfirmed(reason: UploadRejection) {
  return reason.kind === 'auth' || reason.kind === 'permission' || reason.kind === 'missing';
}
export const uploadResultSchema = z
  .object({
    outcome: z.enum(['verified', 'unchanged', 'unknown', 'conflict']),
    document: documentSchema.nullable(),
    rejection: rejectionSchema.optional(),
  })
  .strict()
  .refine(
    (result) =>
      !result.rejection ||
      result.outcome === 'unchanged' ||
      (result.outcome === 'unknown' && canReportUnconfirmed(result.rejection)),
  );
export type UploadResult = z.infer<typeof uploadResultSchema>;
export function writeCapability(componentState: unknown): FlowDocument['capability'] {
  if (componentState === 0) return 'writable';
  if (componentState === 1) return 'draft';
  return 'protected';
}
