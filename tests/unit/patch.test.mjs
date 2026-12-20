import assert from 'node:assert/strict';
import test from 'node:test';
import { writeCapability } from '../../.cache/node/contracts/editor.js';
import { structurallyEqual } from '../../.cache/node/core/definition.js';
import { applyAnswer, fence, parseAnswer } from '../../.cache/node/core/patch.js';

const hash = 'a'.repeat(64);
const source = {
  $schema: 'test',
  contentVersion: '1',
  triggers: {},
  actions: { 'a/b~c': { type: 'Compose', inputs: ['first'] } },
  unknown: { keep: 1 },
};
const envelope = (patch, baseSha256 = hash) =>
  parseAnswer(fence(JSON.stringify({ baseSha256, summary: 'Edit', patch }), 'json'));

test('atomic patch preserves unknown fields and handles escaped keys and array insertion', () => {
  const next = applyAnswer(
    source,
    envelope([
      { op: 'add', path: '/actions/a~1b~0c/inputs/-', value: 'second' },
      { op: 'replace', path: '/actions/a~1b~0c/inputs/0', value: 'changed' },
    ]),
    hash,
  );
  const value = next.definition;
  assert.deepEqual(value.unknown, { keep: 1 });
  assert.deepEqual(value.actions['a/b~c'].inputs, ['changed', 'second']);
});
test('malformed, unsafe and unsupported patches fail without modifying the source', () => {
  for (const path of [
    '/actions/~2x',
    '/__proto__/polluted',
    '/constructor/prototype/polluted',
    '/actions/a~1b~0c/inputs/01',
    '/missing/value',
  ]) {
    assert.throws(() => applyAnswer(source, envelope([{ op: 'add', path, value: true }]), hash));
    assert.deepEqual(source.unknown, { keep: 1 });
  }
  assert.equal({}.polluted, undefined);
  assert.throws(() => envelope([{ op: 'move', path: '/actions/a' }]), { code: 'PATCH_INVALID' });
  assert.throws(() =>
    applyAnswer(
      source,
      envelope([
        { op: 'add', path: '/unknown/ok', value: true },
        { op: 'remove', path: '/missing' },
      ]),
      hash,
    ),
  );
  assert.equal(source.unknown.ok, undefined);
});
test('wrong bases, invalid final structures and non-envelope answers are refused', () => {
  assert.throws(() => applyAnswer(source, envelope([], 'b'.repeat(64)), hash), {
    code: 'PATCH_BASE_MISMATCH',
  });
  assert.throws(() => applyAnswer(source, envelope([{ op: 'remove', path: '/triggers' }]), hash), {
    code: 'PATCH_RESULT_INVALID',
  });
  for (const value of ['[]', 'null', '{}', JSON.stringify([envelope([])])])
    assert.throws(() => parseAnswer(value), { code: 'PATCH_INVALID' });
});
test('chat text accepts one complete envelope, never a choice between different edits', () => {
  const first = envelope([{ op: 'add', path: '/note', value: '} " {' }]);
  const body = JSON.stringify(first);
  const oversized = JSON.stringify({ ...first, patch: Array(501).fill(first.patch[0]) });
  assert.throws(() => parseAnswer(oversized + body), { code: 'PATCH_AMBIGUOUS' });
  assert.deepEqual(parseAnswer(`{"example":"test"}${body}`), first);
  for (const input of [
    body,
    fence(body, ''),
    `提案 ${body} 以上`,
    `OK\n${fence(body, 'json')}\nDone`,
    `Notes [\r\n\`\`\`json\r\n${body}\r\n\`\`\``,
    `説明 {"\n${fence(body, 'json')}`,
    `${body}\n${body}`,
  ])
    assert.deepEqual(parseAnswer(input), first);
  assert.throws(() => parseAnswer(`${body}\n${JSON.stringify(envelope([]))}`), {
    code: 'PATCH_AMBIGUOUS',
  });
  const second = JSON.stringify({ ...first, summary: 'Alternative', patch: [] });
  assert.throws(
    () => parseAnswer(`${body}\nNotes [\n${fence(body, 'json')}\n${fence(second, 'json')}`),
    (error) => {
      assert.equal(error.code, 'PATCH_AMBIGUOUS');
      assert.deepEqual(error.choices, [
        {
          text: body,
          summary: 'Edit',
          count: 1,
          firstPath: '/note',
          firstValue: JSON.stringify(first.patch[0].value),
        },
        { text: second, summary: 'Alternative', count: 0 },
      ]);
      return true;
    },
  );
  assert.throws(() => parseAnswer(fence(`[${body}]`, 'json')), { code: 'PATCH_INVALID' });
  assert.throws(() => envelope(Array(501).fill({ op: 'remove', path: '/name' })), {
    code: 'PATCH_TOO_LARGE',
  });
});
test('operation comments are metadata but a comment inside a value remains definition data', () => {
  const operation = { op: 'add', path: '/note', value: { comment: 'keep' } };
  assert.deepEqual(envelope([{ ...operation, comment: 'explanation' }]).patch, [operation]);
  for (const extra of [{ comment: [] }, { from: '/x' }]) {
    assert.throws(() => envelope([{ ...operation, ...extra }]), { code: 'PATCH_INVALID' });
  }
});
test('empty answers remain recoverable and code fences contain arbitrary backtick content', () => {
  assert.equal(envelope([]).patch.length, 0);
  assert.ok(fence('```literal````').startsWith('`````text'));
  assert.equal(structurallyEqual({ a: 1, b: [2] }, { b: [2], a: 1 }), true);
  assert.equal(structurallyEqual({ a: [1, 2] }, { a: [2, 1] }), false);
});
test('only the exact numeric Published state allows upload; draft state locks editing', () => {
  assert.equal(writeCapability(0), 'writable');
  assert.equal(writeCapability(1), 'draft');
  for (const value of [2, 3, null, undefined, '0', false, {}, 99])
    assert.equal(writeCapability(value), 'protected');
});
