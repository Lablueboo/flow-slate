import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectDefinition, readDefinition } from '../../.cache/node/core/definition.js';

const base = { $schema: 'schema', contentVersion: '1.0.0.0', triggers: {}, actions: {} };
for (const [text, issue] of [
  ['', 'INVALID_JSON'],
  ['{', 'INVALID_JSON'],
  ['null', 'INVALID_DEFINITION'],
  ['[]', 'INVALID_DEFINITION'],
  ['true', 'INVALID_DEFINITION'],
  ['{}', 'MISSING_DEFINITION_FIELDS'],
  [JSON.stringify({ ...base, actions: [] }), 'INVALID_CONTAINERS'],
  [JSON.stringify({ ...base, triggers: null }), 'INVALID_CONTAINERS'],
]) {
  test(`refuse ${text.slice(0, 45)} with ${issue}`, () =>
    assert.deepEqual(readDefinition(text), { ok: false, issue }));
}
test('retains exact text and unknown root/nested data', () => {
  const text = `  ${JSON.stringify({ ...base, custom: { future: ['値', 'ภาษาไทย', 1] }, actions: { A: { type: 'FutureAction', opaque: { keep: true } } } }, null, 2)}\n`;
  const result = readDefinition(text);
  assert.equal(result.ok, true);
  assert.equal(result.text, text);
  assert.deepEqual(result.definition, JSON.parse(text));
  assert.deepEqual(result.definition.actions.A.opaque, { keep: true });
});
test('does not impose a closed schema on extra properties', () => {
  const result = readDefinition(
    '{"$schema":"s","contentVersion":"1","triggers":{},"actions":{},"__proto__":{"keep":true}}',
  );
  assert.equal(result.ok, true);
  assert.equal(Object.hasOwn(result.definition, '__proto__'), true);
  assert.equal({}.keep, undefined);
});
test('reports top-level counts, not an invented total over nested actions', () => {
  const text = JSON.stringify({
    ...base,
    triggers: { Start: {} },
    actions: { Group: { actions: { Nested: {} } }, End: {} },
  });
  assert.deepEqual(inspectDefinition(text), { ok: true, summary: { triggers: 1, actions: 2 } });
});
test('inspection never returns a copy of the business document', () => {
  const result = inspectDefinition(JSON.stringify({ ...base, companySecret: 'private' }));
  assert.equal(JSON.stringify(result).includes('private'), false);
  assert.equal(Object.hasOwn(result, 'definition'), false);
});
