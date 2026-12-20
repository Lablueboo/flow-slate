import type { TransportError } from '../contracts/protocol.js';

export const diagnosticSources = ['reader', 'flow-rp', 'inventory', 'document', 'cli'] as const;
export const diagnosticReasons = [
  'network',
  'upstream-status',
  'invalid-json',
  'invalid-continuation',
  'invalid-collection',
  'invalid-schema',
  'duplicate-id',
  'invalid-document',
] as const;

export type Diagnostic = {
  source?: (typeof diagnosticSources)[number];
  reason?: (typeof diagnosticReasons)[number];
  path?: readonly PropertyKey[];
  upstreamStatus?: number;
};

// This allowlist is deliberately independent of schema input: even a property
// name supplied by Microsoft must never be copied into a diagnostic unchecked.
const fields = new Set([
  'name',
  'properties',
  'displayName',
  'workflowEntityId',
  'workflowUniqueId',
  'sharingType',
  'userType',
  'state',
  'lastModifiedTime',
  'createdTime',
  'workflowid',
  'workflowidunique',
  'ismanaged',
  'friendlyname',
  'solutionid',
  'id',
  'url',
  'value',
  'clientdata',
  'category',
  'type',
  'componentstate',
]);

export function schemaPath(path: readonly PropertyKey[]): string | undefined {
  const safe = path.map((part) =>
    typeof part === 'number' ? '[]' : typeof part === 'string' && fields.has(part) ? part : '*',
  );
  return safe.length ? safe.slice(0, 8).join('.') : undefined;
}

export class AppError extends Error {
  constructor(
    readonly code: TransportError,
    readonly status = 400,
    readonly diagnostic?: Diagnostic,
  ) {
    super(code);
  }
}
