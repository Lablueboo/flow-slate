export const DEFINITION_ISSUES = [
  'INVALID_JSON',
  'INVALID_DEFINITION',
  'MISSING_DEFINITION_FIELDS',
  'INVALID_CONTAINERS',
] as const;

export type DefinitionIssue = (typeof DEFINITION_ISSUES)[number];
export type FlowDefinition = Record<string, unknown> & {
  triggers: Record<string, unknown>;
  actions: Record<string, unknown>;
};
export type DefinitionResult =
  | { ok: true; text: string; definition: FlowDefinition }
  | { ok: false; issue: DefinitionIssue };
export type InspectionResult =
  | { ok: true; summary: { triggers: number; actions: number } }
  | { ok: false; issue: DefinitionIssue };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function structurallyEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((value, i) => structurallyEqual(value, b[i]));
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && structurallyEqual(a[key], b[key]))
  );
}

export function compareReadBackDefinition(submitted: unknown, stored: unknown) {
  if (structurallyEqual(submitted, stored)) return 'exact';
  if (
    !isRecord(submitted) ||
    !isRecord(stored) ||
    !isRecord(submitted.triggers) ||
    !isRecord(stored.triggers)
  )
    return 'different';
  const submittedTriggers = { ...submitted.triggers };
  const storedTriggers = { ...stored.triggers };
  let supplemented = false;
  for (const [name, trigger] of Object.entries(submitted.triggers)) {
    const saved = storedTriggers[name];
    if (
      !isRecord(trigger) ||
      trigger.type !== 'Recurrence' ||
      !isRecord(trigger.recurrence) ||
      (Object.hasOwn(trigger, 'evaluatedRecurrence') && !isRecord(trigger.evaluatedRecurrence)) ||
      !isRecord(saved) ||
      !Object.hasOwn(saved, 'evaluatedRecurrence') ||
      !structurallyEqual(trigger.recurrence, saved.evaluatedRecurrence)
    )
      continue;
    const comparableSaved = { ...saved };
    delete comparableSaved.evaluatedRecurrence;
    storedTriggers[name] = comparableSaved;
    if (Object.hasOwn(trigger, 'evaluatedRecurrence')) {
      const comparableSubmitted = { ...trigger };
      delete comparableSubmitted.evaluatedRecurrence;
      submittedTriggers[name] = comparableSubmitted;
    }
    supplemented = true;
  }
  return supplemented &&
    structurallyEqual(
      { ...submitted, triggers: submittedTriggers },
      { ...stored, triggers: storedTriggers },
    )
    ? 'service-supplemented'
    : 'different';
}

/** Shape inspection, not a WDL compiler. Never normalize or reconstruct a flow. */
export function readDefinition(text: string): DefinitionResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, issue: 'INVALID_JSON' };
  }
  const result = validateDefinition(value);
  return result.ok ? { ok: true, text, definition: result.definition } : result;
}

export function validateDefinition(
  value: unknown,
):
  | { ok: true; definition: FlowDefinition }
  | { ok: false; issue: Exclude<DefinitionIssue, 'INVALID_JSON'> } {
  if (!isRecord(value)) return { ok: false, issue: 'INVALID_DEFINITION' };
  if (
    !['$schema', 'contentVersion', 'triggers', 'actions'].every((key) => Object.hasOwn(value, key))
  ) {
    return { ok: false, issue: 'MISSING_DEFINITION_FIELDS' };
  }
  if (!isRecord(value.triggers) || !isRecord(value.actions)) {
    return { ok: false, issue: 'INVALID_CONTAINERS' };
  }
  return { ok: true, definition: value as FlowDefinition };
}

export function inspectDefinition(text: string): InspectionResult {
  const result = readDefinition(text);
  if (!result.ok) return result;
  return {
    ok: true,
    summary: {
      triggers: Object.keys(result.definition.triggers).length,
      actions: Object.keys(result.definition.actions).length,
    },
  };
}
