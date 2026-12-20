import { isRecord, readDefinition } from './definition.js';
import { expressionReferences } from './expression-references.js';

export type SourceSpan = { start: number; end: number };
export type ActionRecord = {
  name: string;
  type: string;
  path: string[];
  pointer: string;
  parent: string | null;
  depth: number;
  value: Record<string, unknown>;
  span: SourceSpan;
};
export type AdvisoryCode =
  | 'RUN_AFTER_TARGET_MISSING'
  | 'RUN_AFTER_SELF_REFERENCE'
  | 'RUN_AFTER_CYCLE'
  | 'ACTION_REFERENCE_MISSING'
  | 'VARIABLE_NOT_INITIALIZED'
  | 'VARIABLE_DUPLICATE_INITIALIZATION'
  | 'VARIABLE_UNUSED';
export type Advisory = {
  code: AdvisoryCode;
  subject: string;
  action: ActionRecord;
  span: SourceSpan;
};
export const jsonPointer = (path: (string | number)[]) =>
  path.length
    ? `/${path.map((part) => String(part).replaceAll('~', '~0').replaceAll('/', '~1')).join('/')}`
    : '';

type SourceProperty = { name: string; key: SourceSpan; value: SourceSpan };
// Offset indexing only: readDefinition owns validation. The ordered property
// spans also let recurrence edits preserve unrelated bytes and duplicate keys.
function sourceIndex(text: string) {
  const keys = new Map<string, SourceSpan>();
  const values = new Map<string, SourceSpan>();
  const properties = new Map<string, SourceProperty[]>();
  let offset = 0;
  const space = () => {
    while (/\s/.test(text[offset] ?? '') && offset < text.length) offset++;
  };
  const string = () => {
    const start = offset++;
    while (offset < text.length) {
      const char = text[offset++];
      if (char === '\\') offset++;
      else if (char === '"') break;
    }
    return { start, end: offset };
  };
  function value(path: (string | number)[]): SourceSpan {
    space();
    const start = offset;
    const pointer = jsonPointer(path);
    if (text[offset] === '{') {
      const members: SourceProperty[] = [];
      properties.set(pointer, members);
      offset++;
      space();
      while (text[offset] !== '}') {
        const key = string();
        const name = JSON.parse(text.slice(key.start, key.end)) as string;
        const child = [...path, name];
        const childPointer = jsonPointer(child);
        if (keys.has(childPointer)) {
          // JSON.parse keeps the last property. Do not analyze shadowed strings
          // left under an earlier duplicate object or array.
          for (const map of [keys, values])
            for (const entry of map.keys())
              if (entry.startsWith(`${childPointer}/`)) map.delete(entry);
          for (const entry of properties.keys())
            if (entry === childPointer || entry.startsWith(`${childPointer}/`))
              properties.delete(entry);
        }
        keys.set(childPointer, key);
        space();
        offset++;
        members.push({ name, key, value: value(child) });
        space();
        if (text[offset] !== ',') break;
        offset++;
        space();
      }
      offset++;
    } else if (text[offset] === '[') {
      offset++;
      space();
      for (let index = 0; text[offset] !== ']'; index++) {
        value([...path, index]);
        space();
        if (text[offset] !== ',') break;
        offset++;
      }
      offset++;
    } else if (text[offset] === '"') string();
    else while (offset < text.length && !/[\s,}\]]/.test(text[offset] as string)) offset++;
    const span = { start, end: offset };
    values.set(pointer, span);
    return span;
  }
  value([]);
  return { keys, values, properties };
}

export function analyzeDefinition(text: string) {
  const parsed = readDefinition(text);
  if (!parsed.ok) return { ok: false as const, issue: parsed.issue, actions: [], issues: [] };
  const source = sourceIndex(text);
  const actions: ActionRecord[] = [];
  let graphIssue: string | null = null;
  function checkGraphContainer(value: unknown, path: string[]): value is Record<string, unknown> {
    if (isRecord(value)) return true;
    if (value !== undefined) graphIssue ??= jsonPointer(path);
    return false;
  }
  function visit(container: unknown, path: string[], parent: ActionRecord | null) {
    if (!checkGraphContainer(container, path)) return;
    for (const [name, value] of Object.entries(container)) {
      const actionPath = [...path, name];
      if (!checkGraphContainer(value, actionPath)) continue;
      const pointer = jsonPointer(actionPath);
      const action: ActionRecord = {
        name,
        type: typeof value.type === 'string' ? value.type : '',
        path: actionPath,
        pointer,
        parent: parent?.pointer ?? null,
        depth: parent ? parent.depth + 1 : 0,
        value,
        span: source.keys.get(pointer) as SourceSpan,
      };
      actions.push(action);
      if (['Scope', 'Foreach', 'Until', 'If'].includes(action.type))
        visit(value.actions, [...actionPath, 'actions'], action);
      if (action.type === 'If' && checkGraphContainer(value.else, [...actionPath, 'else']))
        visit(value.else.actions, [...actionPath, 'else', 'actions'], action);
      if (action.type === 'Switch') {
        if (checkGraphContainer(value.cases, [...actionPath, 'cases']))
          for (const [name, branch] of Object.entries(value.cases))
            if (checkGraphContainer(branch, [...actionPath, 'cases', name]))
              visit(branch.actions, [...actionPath, 'cases', name, 'actions'], action);
        if (checkGraphContainer(value.default, [...actionPath, 'default']))
          visit(value.default.actions, [...actionPath, 'default', 'actions'], action);
      }
    }
  }
  visit(parsed.definition.actions, ['actions'], null);
  const issues: Advisory[] = [];
  const scopes = new Map<string, Map<string, ActionRecord>>();
  for (const action of actions) {
    const key = jsonPointer(action.path.slice(0, -1));
    if (!scopes.has(key)) scopes.set(key, new Map());
    scopes.get(key)?.set(action.name, action);
  }
  for (const scope of scopes.values()) {
    const dependencies = new Map<string, string[]>();
    for (const action of scope.values()) {
      const { runAfter } = action.value;
      const dependenciesByName = checkGraphContainer(runAfter, [...action.path, 'runAfter'])
        ? runAfter
        : {};
      const targets = Object.keys(dependenciesByName);
      dependencies.set(
        action.name,
        targets.filter((target) => target !== action.name && scope.has(target)),
      );
      for (const target of targets) {
        const statuses = dependenciesByName[target];
        if (
          !Array.isArray(statuses) ||
          !statuses.length ||
          statuses.some((status) => typeof status !== 'string' || !status.trim())
        )
          graphIssue ??= jsonPointer([...action.path, 'runAfter', target]);
        const code =
          target === action.name
            ? 'RUN_AFTER_SELF_REFERENCE'
            : !scope.has(target)
              ? 'RUN_AFTER_TARGET_MISSING'
              : null;
        if (code)
          issues.push({
            code,
            subject: `${action.name} → ${target}`,
            action,
            span: source.keys.get(jsonPointer([...action.path, 'runAfter', target])) ?? action.span,
          });
      }
    }
    const visited = new Set<string>();
    const stack: string[] = [];
    function cycle(name: string) {
      if (stack.includes(name)) {
        const members = stack.slice(stack.indexOf(name));
        const action = scope.get(name) as ActionRecord;
        issues.push({
          code: 'RUN_AFTER_CYCLE',
          subject: members.join(' → '),
          action,
          span: action.span,
        });
        return;
      }
      if (visited.has(name)) return;
      visited.add(name);
      stack.push(name);
      for (const target of dependencies.get(name) ?? []) cycle(target);
      stack.pop();
    }
    for (const name of scope.keys()) cycle(name);
  }
  type Variable = { name: string; action: ActionRecord; span: SourceSpan };
  const declarations = new Map<string, Variable>();
  const usages: Variable[] = [];
  let uncertainVariables = false;
  for (const action of actions) {
    const inputs = action.value.inputs;
    if (!isRecord(inputs)) continue;
    if (action.type === 'InitializeVariable' && Array.isArray(inputs.variables)) {
      inputs.variables.forEach((entry, index) => {
        if (!isRecord(entry) || typeof entry.name !== 'string') return;
        const key = entry.name.toLowerCase();
        const declaration = {
          name: entry.name,
          action,
          span:
            source.values.get(
              jsonPointer([...action.path, 'inputs', 'variables', index, 'name']),
            ) ?? action.span,
        };
        if (entry.name.startsWith('@')) uncertainVariables = true;
        if (declarations.has(key))
          issues.push({
            code: 'VARIABLE_DUPLICATE_INITIALIZATION',
            subject: entry.name,
            action,
            span: declaration.span,
          });
        else declarations.set(key, declaration);
      });
    }
    if (
      [
        'SetVariable',
        'IncrementVariable',
        'DecrementVariable',
        'AppendToStringVariable',
        'AppendToArrayVariable',
      ].includes(action.type) &&
      typeof inputs.name === 'string' &&
      inputs.name
    ) {
      if (inputs.name.startsWith('@')) uncertainVariables = true;
      else
        usages.push({
          name: inputs.name,
          action,
          span: source.values.get(jsonPointer([...action.path, 'inputs', 'name'])) ?? action.span,
        });
    }
  }
  const owners = new Map(actions.map((action) => [action.pointer, action]));
  for (const [name, value] of Object.entries(parsed.definition.triggers)) {
    const path = ['triggers', name];
    if (!checkGraphContainer(value, path)) continue;
    const pointer = jsonPointer(path);
    owners.set(pointer, {
      name,
      value,
      path,
      pointer,
      parent: null,
      depth: 0,
      type: typeof value.type === 'string' ? value.type : '',
      span: source.keys.get(pointer) as SourceSpan,
    });
  }
  const names = new Set(actions.map((action) => action.name.toLowerCase()));
  for (const [pointer, span] of source.values) {
    if (text[span.start] !== '"') continue;
    let parent = pointer;
    let field = '';
    let owner: ActionRecord | undefined;
    while (parent.includes('/')) {
      const separator = parent.lastIndexOf('/');
      field = parent.slice(separator + 1);
      parent = parent.slice(0, separator);
      owner = owners.get(parent);
      if (owner) break;
    }
    const scanned = expressionReferences(text, span);
    if (scanned.uncertainVariables) uncertainVariables = true;
    if (
      !owner ||
      !['inputs', 'expression', 'foreach', 'conditions', 'splitOn', 'recurrence'].includes(field)
    ) {
      // Unknown expression-bearing fields can hide a use. They must not create
      // missing-reference claims, but neither can we prove a variable unused.
      if (scanned.references.some((reference) => reference.functionName === 'variables'))
        uncertainVariables = true;
      continue;
    }
    for (const reference of scanned.references) {
      if (reference.functionName === 'variables')
        usages.push({ name: reference.name, action: owner, span: reference.span });
      else if (!names.has(reference.name.toLowerCase()))
        issues.push({
          code: 'ACTION_REFERENCE_MISSING',
          subject: reference.name,
          action: owner,
          span: reference.span,
        });
    }
  }
  const usedNames = new Set(usages.map((usage) => usage.name.toLowerCase()));
  for (const usage of usages)
    if (!declarations.has(usage.name.toLowerCase()))
      issues.push({
        code: 'VARIABLE_NOT_INITIALIZED',
        subject: usage.name,
        action: usage.action,
        span: usage.span,
      });
  if (!uncertainVariables)
    for (const [name, declaration] of declarations)
      if (!usedNames.has(name))
        issues.push({
          code: 'VARIABLE_UNUSED',
          subject: declaration.name,
          action: declaration.action,
          span: declaration.span,
        });
  return {
    ok: true as const,
    text,
    definition: parsed.definition,
    actions,
    issues,
    source,
    graphIssue,
  };
}
