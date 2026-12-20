import { type analyzeDefinition, jsonPointer } from './analysis.js';
import { isRecord, structurallyEqual } from './definition.js';

export type PatchReviewChange = {
  path: string;
  before: unknown;
  after: unknown;
  kind: 'added' | 'removed' | 'changed';
  connection: boolean;
};

type Analysis = Extract<ReturnType<typeof analyzeDefinition>, { ok: true }>;
function connectionFields(snapshot: Analysis) {
  const fields = new Map<string, unknown>();
  const hosts = new Set<string>();
  const actionParents = new Map<string, string | null>();
  const indexed = { fields, hosts, actionParents };
  for (const [path, span] of snapshot.source.values) {
    if (path.endsWith('/$connections') || path.endsWith('/$connection')) {
      fields.set(path, JSON.parse(snapshot.text.slice(span.start, span.end)));
    }
  }
  function addHost(path: string, step: unknown) {
    if (
      !isRecord(step) ||
      typeof step.type !== 'string' ||
      !/^(?:Open)?ApiConnection(?:Webhook|Notification)?$/.test(step.type) ||
      !isRecord(step.inputs) ||
      !isRecord(step.inputs.host)
    )
      return;
    const host = step.inputs.host;
    for (const key of ['connectionName', 'apiId']) {
      if (Object.hasOwn(host, key)) {
        fields.set(`${path}/inputs/host/${key}`, host[key]);
        hosts.add(path);
      }
    }
  }
  for (const [name, trigger] of Object.entries(snapshot.definition.triggers)) {
    addHost(jsonPointer(['triggers', name]), trigger);
  }
  for (const action of snapshot.actions) {
    actionParents.set(action.pointer, action.parent);
    addHost(action.pointer, action.value);
  }
  return indexed;
}

function* pathAndParents(path: string) {
  yield path;
  while (path) {
    path = path.slice(0, path.lastIndexOf('/'));
    yield path;
  }
}

function collect(
  changes: PatchReviewChange[],
  before: unknown,
  after: unknown,
  path: string,
  connection: boolean,
) {
  if (before === after) return;
  const previous = connection && before === undefined ? {} : before;
  const next = connection && after === undefined ? {} : after;
  if (isRecord(previous) && isRecord(next)) {
    const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
    for (const key of keys) {
      collect(
        changes,
        Object.hasOwn(previous, key) ? previous[key] : undefined,
        Object.hasOwn(next, key) ? next[key] : undefined,
        path + jsonPointer([key]),
        connection,
      );
    }
    if (keys.size) return;
  }
  if (structurallyEqual(before, after)) return;
  const kind = before === undefined ? 'added' : after === undefined ? 'removed' : 'changed';
  changes.push({ path, before, after, kind, connection });
}

export function reviewUploadConnections(
  original: Analysis,
  modified: Analysis,
): PatchReviewChange[] {
  const previous = connectionFields(original).fields;
  const next = connectionFields(modified).fields;
  const changes: PatchReviewChange[] = [];
  for (const path of new Set([...previous.keys(), ...next.keys()])) {
    if (/\/\$connections?\//.test(path)) continue;
    collect(changes, previous.get(path), next.get(path), path, true);
  }
  return changes;
}

export function reviewPatchChanges(before: Analysis, after: Analysis): PatchReviewChange[] {
  const changes: PatchReviewChange[] = [];
  collect(changes, before.definition, after.definition, '', false);
  if (!changes.length) return changes;

  const previous = connectionFields(before);
  const next = connectionFields(after);
  const changedFields = new Set<string>();
  const containingPaths = new Set<string>();
  for (const path of new Set([...previous.fields.keys(), ...next.fields.keys()])) {
    if (
      previous.fields.has(path) &&
      next.fields.has(path) &&
      structurallyEqual(previous.fields.get(path), next.fields.get(path))
    )
      continue;
    changedFields.add(path);
    for (const ancestor of pathAndParents(path)) containingPaths.add(ancestor);
  }
  const connectorTypePaths = new Set<string>();
  for (const [active, inactive] of [
    [previous, next],
    [next, previous],
  ] as const) {
    for (const host of active.hosts) {
      if (inactive.hosts.has(host)) continue;
      let step: string | null = host;
      while (step !== null) {
        connectorTypePaths.add(`${step}/type`);
        step = active.actionParents.get(step) ?? null;
      }
    }
  }
  for (const change of changes) {
    change.connection =
      connectorTypePaths.has(change.path) ||
      containingPaths.has(change.path) ||
      [...pathAndParents(change.path)].some((path) => changedFields.has(path));
  }
  return changes;
}
