import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeDefinition } from '../../.cache/node/core/analysis.js';
import { applyAnswer } from '../../.cache/node/core/patch.js';
import {
  reviewPatchChanges as compare,
  reviewUploadConnections,
} from '../../.cache/node/core/patch-review.js';

function reviewPatchChanges(before, after) {
  return compare(
    analyzeDefinition(JSON.stringify(before)),
    analyzeDefinition(JSON.stringify(after)),
  );
}
const flow = (fields = {}) => ({
  $schema: 'test',
  contentVersion: '1',
  triggers: {},
  actions: {},
  ...fields,
});
const connector = (connectionName) => ({
  type: 'OpenApiConnection',
  inputs: { host: { connectionName, apiId: 'shared_sharepointonline' } },
});

test('upload compares the original and final bindings, omitting ordinary and reverted edits', () => {
  const original = flow({
    parameters: { $connections: { defaultValue: { primary: { id: 'old' } } } },
    actions: { Save: connector('restored') },
  });
  const modified = structuredClone(original);
  const before = analyzeDefinition(JSON.stringify(original));
  const review = () => reviewUploadConnections(before, analyzeDefinition(JSON.stringify(modified)));
  modified.actions.Save.inputs.host.connectionName = 'other';
  modified.actions.Save.inputs.host.operationId = 'save';
  assert.equal(review()[0].after, 'other');
  modified.actions.Save.inputs.host.connectionName = 'restored';
  assert.deepEqual(review(), []);
  modified.parameters.$connections.defaultValue.primary.id = 'new';
  assert.deepEqual(review(), [
    {
      path: '/parameters/$connections/defaultValue/primary/id',
      before: 'old',
      after: 'new',
      kind: 'changed',
      connection: true,
    },
  ]);
});

test('upload isolates added and removed connection values from enclosing action payloads', () => {
  const original = flow({ triggers: { Manual: connector('old') } });
  const modified = flow({ actions: { 'New/~': connector('new') } });
  modified.actions['New/~'].inputs.body = 'ordinary payload';
  const changes = reviewUploadConnections(
    analyzeDefinition(JSON.stringify(original)),
    analyzeDefinition(JSON.stringify(modified)),
  );
  assert.deepEqual(
    changes.map(({ path, kind, before, after }) => [path, kind, before, after]),
    [
      ['/triggers/Manual/inputs/host/connectionName', 'removed', 'old', undefined],
      ['/triggers/Manual/inputs/host/apiId', 'removed', 'shared_sharepointonline', undefined],
      ['/actions/New~1~0/inputs/host/connectionName', 'added', undefined, 'new'],
      ['/actions/New~1~0/inputs/host/apiId', 'added', undefined, 'shared_sharepointonline'],
    ],
  );
});

test('upload shows newly added binding leaves once, including nested connection nodes', () => {
  const original = analyzeDefinition(JSON.stringify(flow()));
  const changed = analyzeDefinition(
    JSON.stringify(
      flow({
        parameters: { $connections: { defaultValue: { primary: { $connection: { id: 'new' } } } } },
      }),
    ),
  );
  const path = '/parameters/$connections/defaultValue/primary/$connection/id';
  assert.deepEqual(reviewUploadConnections(original, changed), [
    { path, kind: 'added', connection: true, before: undefined, after: 'new' },
  ]);
  assert.deepEqual(reviewUploadConnections(changed, original), [
    { path, kind: 'removed', connection: true, before: 'new', after: undefined },
  ]);
});

test('review reports actual net changes to connection fields inside a root replacement', () => {
  const before = flow({
    parameters: { $connections: { defaultValue: { SharePoint: 'original' } } },
  });
  const root = flow({ parameters: { $connections: { defaultValue: { SharePoint: 'changed' } } } });
  const result = applyAnswer(
    before,
    { baseSha256: 'test', summary: '', patch: [{ op: 'replace', path: '', value: root }] },
    'test',
  );
  assert.equal(result.ok, true);
  assert.deepEqual(reviewPatchChanges(before, result.definition), [
    {
      path: '/parameters/$connections/defaultValue/SharePoint',
      before: 'original',
      after: 'changed',
      kind: 'changed',
      connection: true,
    },
  ]);
});

test('review marks added and removed connector steps and escaped nested executable pointers', () => {
  const before = flow({
    triggers: { Removed: connector('old') },
    actions: { Condition: { type: 'If', else: { actions: { 'Send/~': connector('old') } } } },
  });
  const after = flow({
    triggers: { Added: connector('new') },
    actions: { Condition: { type: 'If', else: { actions: { 'Send/~': connector('new') } } } },
  });
  assert.deepEqual(reviewPatchChanges(before, after), [
    {
      path: '/triggers/Removed',
      before: before.triggers.Removed,
      after: undefined,
      kind: 'removed',
      connection: true,
    },
    {
      path: '/triggers/Added',
      before: undefined,
      after: after.triggers.Added,
      kind: 'added',
      connection: true,
    },
    {
      path: '/actions/Condition/else/actions/Send~1~0/inputs/host/connectionName',
      before: 'old',
      after: 'new',
      kind: 'changed',
      connection: true,
    },
  ]);
});

test('only connector host identity changes mark real selectors, not nearby or payload data', () => {
  const before = flow({
    actions: {
      Send: connector('sharepoint'),
      Compose: { type: 'Compose', inputs: { host: { apiId: 'payload' }, label: 'before' } },
    },
  });
  const after = structuredClone(before);
  after.actions.Send.inputs.host.apiId = 'shared_onedrive';
  after.actions.Send.inputs.host.operationId = 'operation';
  after.actions.Compose.inputs.host.apiId = 'other payload';
  after.actions.Compose.inputs.label = 'after';
  assert.deepEqual(
    reviewPatchChanges(before, after).map(({ path, connection }) => [path, connection]),
    [
      ['/actions/Send/inputs/host/apiId', true],
      ['/actions/Send/inputs/host/operationId', false],
      ['/actions/Compose/inputs/host/apiId', false],
      ['/actions/Compose/inputs/label', false],
    ],
  );
});

test('changing only a step type reports a connection when it activates or deactivates a host', () => {
  for (const [before, after, path] of [
    [
      flow({ actions: { Send: { ...connector('existing'), type: 'Compose' } } }),
      flow({ actions: { Send: connector('existing') } }),
      '/actions/Send/type',
    ],
    [
      flow({ actions: { Wrap: { type: 'Compose', actions: { Send: connector('existing') } } } }),
      flow({ actions: { Wrap: { type: 'Scope', actions: { Send: connector('existing') } } } }),
      '/actions/Wrap/type',
    ],
  ]) {
    for (const [oldDefinition, newDefinition] of [
      [before, after],
      [after, before],
    ]) {
      assert.deepEqual(
        reviewPatchChanges(oldDefinition, newDefinition).map(({ path, connection }) => [
          path,
          connection,
        ]),
        [[path, true]],
      );
    }
  }
});

test('a container type change with the same executable host stays unmarked', () => {
  const before = flow({
    actions: { Wrap: { type: 'Scope', actions: { Send: connector('existing') } } },
  });
  const after = structuredClone(before);
  after.actions.Wrap.type = 'Foreach';
  assert.equal(reviewPatchChanges(before, after)[0].connection, false);
});

test('array edits are one review item and unchanged connection nodes stay unmarked', () => {
  const before = flow({
    custom: [{ $connection: { first: 'bind', second: 'other' }, value: 'before' }],
  });
  const after = flow({
    custom: [{ value: 'after', $connection: { second: 'other', first: 'bind' } }],
  });
  const [item] = reviewPatchChanges(before, after);
  assert.deepEqual(item, {
    path: '/custom',
    before: before.custom,
    after: after.custom,
    kind: 'changed',
    connection: false,
  });
  after.custom[0].$connection.first = 'modified';
  assert.equal(reviewPatchChanges(before, after)[0].connection, true);
  after.custom[0].$connection.first = 'bind';
  after.custom[0].value = 'before';
  assert.deepEqual(reviewPatchChanges(before, after), []);
});
