import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { MAX_PATCH_OPERATIONS } from '../../.cache/node/core/patch.js';
import { buildPrompt } from '../../.cache/node/core/prompt.js';

const definition = {
  triggers: {},
  actions: { Send: { type: 'Compose', inputs: '<a href="https://example.test">````</a>' } },
};
const compact = JSON.stringify(definition);
const input = {
  flowName: '  Approval\n Flow  ',
  language: 'ja',
  request: '承認を追加して',
  definition,
  hash: createHash('sha256').update(compact).digest('hex'),
  diagnostics: [],
};

test('all patch requests keep the same structural and naming rules, even on repair', () => {
  const prior = { error: 'missing action', previousResponse: 'old answer' };
  for (const followUp of [
    undefined,
    { kind: 'repair', ...prior },
    { kind: 'upload', provider: 'dataverse', ...prior },
  ]) {
    const prompt = buildPrompt({ ...input, followUp });
    assert.ok(prompt.startsWith('Flow: Approval Flow\n'));
    assert.ok(prompt.includes(input.request));
    assert.ok(prompt.includes(`"baseSha256":"${input.hash}"`));
    assert.ok(prompt.includes(`CURRENT_DEFINITION_JSON\n\`\`\`\`\`json\n${compact}\n\`\`\`\`\``));
    assert.match(prompt, /Japanese/);
    assert.match(prompt, /NEEDS_INFORMATION:/);
    assert.ok(prompt.includes(`at most ${MAX_PATCH_OPERATIONS} operations`));
    assert.match(prompt, /Never truncate the changes or omit dependent references/);
    assert.match(prompt, /Try\/Catch Scopes[\s\S]*Terminate: Failed/);
    assert.match(prompt, /Limit nesting to 4 levels/);
    assert.match(prompt, /Keep shared-state mutations sequential/);
    assert.match(prompt, /Compose, producing a clear Boolean value/);
    assert.match(prompt, /flow-wide, three-digit sequential number/);
    assert.match(prompt, /insert, delete, or move any action or control, renumber the whole flow/);
    assert.match(
      prompt,
      /update every affected expression, action reference, and runAfter dependency atomically/,
    );
    assert.match(
      prompt,
      /without inserting, deleting, or moving anything, preserve its existing sequence number/,
    );
    assert.match(
      prompt,
      /do not insert, delete, move, or rename any action or control, preserve the existing names/,
    );
    assert.match(
      prompt,
      /only when they are verified as supported by that action's exact operationId/,
    );
    assert.doesNotMatch(prompt, /LOCAL_STATIC_ANALYSIS/);
    if (followUp) {
      assert.ok(prompt.includes(prior.error));
      assert.ok(prompt.includes(prior.previousResponse));
    }
  }
});

test('diagnostics report the current subject and path as advice alongside the hash', () => {
  const prompt = buildPrompt({
    ...input,
    language: 'th',
    diagnostics: [
      { code: 'ACTION_REFERENCE_MISSING', subject: 'A', path: '/actions/Send', message: 'ไม่มี A' },
    ],
  });
  assert.match(prompt, /Thai/);
  assert.ok(prompt.includes(`BASE_SHA256\n${input.hash}`));
  assert.match(
    prompt,
    /LOCAL_STATIC_ANALYSIS[\s\S]*ACTION_REFERENCE_MISSING.*ไม่มี A.*\/actions\/Send/,
  );
  assert.match(prompt, /Do not invent unrelated changes/);
});

test('stale responses are reference material for a new patch on the current definition', () => {
  const previousResponse = JSON.stringify({
    baseSha256: 'a'.repeat(64),
    summary: 'previous patch',
    patch: [],
  });
  const prompt = buildPrompt({
    ...input,
    request: '',
    followUp: { kind: 'repair', error: 'PATCH_BASE_MISMATCH', previousResponse },
  });
  assert.match(prompt, /preserving intervening edits/);
  assert.match(prompt, /PATCH_BASE_MISMATCH/);
  assert.ok(prompt.includes(`BASE_SHA256\n${input.hash}`));
  assert.ok(prompt.includes(compact));
  assert.ok(prompt.includes(previousResponse));
});

test('upload recovery describes the actual write and keeps human Designer steps separate', () => {
  for (const provider of ['dataverse', 'flowrp']) {
    const failure = { provider, error: 'InvalidTemplate', previousResponse: 'previous patch' };
    const repair = buildPrompt({ ...input, followUp: { ...failure, kind: 'upload' } });
    const designer = buildPrompt({ ...input, followUp: { ...failure, kind: 'designer' } });
    for (const prompt of [repair, designer]) {
      assert.match(prompt, /InvalidTemplate/);
      if (provider === 'dataverse') assert.match(prompt, /conditional Dataverse upload/);
      else {
        assert.match(prompt, /Flow RP/);
        assert.doesNotMatch(prompt, /Dataverse|ETag/);
      }
    }
    assert.match(repair, /Preserve all connection references/);
    assert.match(designer, /step-by-step instructions/);
    assert.ok(designer.includes(compact));
    assert.doesNotMatch(designer, /OUTPUT CONTRACT|previous patch|FLOW STYLE RULES/);
  }
});
