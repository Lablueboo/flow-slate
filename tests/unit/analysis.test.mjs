import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeDefinition } from '../../.cache/node/core/analysis.js';

const text = (actions) =>
  JSON.stringify({ $schema: 'test', contentVersion: '1', triggers: {}, actions }, null, 2);
const leaf = { type: 'Compose', inputs: 'string with \\" and 日本語' };
test('one semantic walk includes only executable containers and indexes escaped source keys', () => {
  const source = text({
    '条件/~': { type: 'If', actions: { Same: leaf }, else: { actions: { Same: leaf } } },
    Switch: {
      type: 'Switch',
      cases: { One: { actions: { Case: leaf } } },
      default: { actions: { Default: leaf } },
    },
    Loop: { type: 'Foreach', actions: { Until: { type: 'Until', actions: { Inner: leaf } } } },
    Payload: {
      type: 'OpenApiConnection',
      inputs: { actions: { Fake: leaf }, nested: [null, true, 12.5] },
      actions: { AlsoFake: leaf },
    },
    Future: { type: 'UnknownControl', actions: { NotGuessed: leaf } },
  });
  const result = analyzeDefinition(source);
  assert.equal(result.ok, true);
  assert.deepEqual(
    result.actions.map((a) => a.name),
    [
      '条件/~',
      'Same',
      'Same',
      'Switch',
      'Case',
      'Default',
      'Loop',
      'Until',
      'Inner',
      'Payload',
      'Future',
    ],
  );
  assert.equal(result.actions[0].pointer, '/actions/条件~1~0');
  assert.equal(result.actions[1].parent, result.actions[0].pointer);
  assert.equal(result.actions[8].depth, 2);
  for (const action of result.actions)
    assert.equal(JSON.parse(source.slice(action.span.start, action.span.end)), action.name);
});
test('runAfter targets are checked within exact branches and payloads do not declare actions', () => {
  const source = text({
    Outer: leaf,
    Scope: {
      type: 'Scope',
      actions: {
        Inner: { type: 'Compose', runAfter: { Outer: ['Succeeded'], Inner: ['Succeeded'] } },
      },
    },
  });
  const result = analyzeDefinition(source);
  assert.deepEqual(
    result.issues.map((i) => i.code),
    ['RUN_AFTER_TARGET_MISSING', 'RUN_AFTER_SELF_REFERENCE'],
  );
  assert.deepEqual(
    result.issues.map((i) => JSON.parse(source.slice(i.span.start, i.span.end))),
    ['Outer', 'Inner'],
  );
});
test('cycles are reported independently of insertion order and acyclic diamonds are accepted', () => {
  const action = (...names) => ({
    type: 'Compose',
    runAfter: Object.fromEntries(names.map((name) => [name, ['Succeeded']])),
  });
  const result = analyzeDefinition(
    text({ A: action('B'), B: action('C'), C: action('A'), D: action('B') }),
  );
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].code, 'RUN_AFTER_CYCLE');
  assert.equal(
    analyzeDefinition(text({ D: action('B', 'C'), C: action('A'), B: action('A'), A: action() }))
      .issues.length,
    0,
  );
});
test('invalid JSON and non-definitions suspend analysis without fabricating an empty valid result', () => {
  for (const source of ['{', '{}', '[1,2]', text({}).replace('"actions": {}', '"actions": []')]) {
    assert.equal(analyzeDefinition(source).ok, false);
  }
});
test('source index uses the last duplicate key consistently with JSON.parse and preserves exact bytes', () => {
  const source =
    '{"$schema":"x","contentVersion":"1","triggers":{},"actions":{"A":{"type":"Compose"},"A":{"type":"Scope","actions":{"B":{}}}}}';
  const result = analyzeDefinition(source);
  assert.equal(result.actions[0].span.start, source.lastIndexOf('"A"'));
  assert.equal(result.actions[0].value.type, 'Scope');
  assert.equal(
    source.slice(
      result.source.values.get('/actions/A').start,
      result.source.values.get('/actions/A').end,
    ),
    '{"type":"Scope","actions":{"B":{}}}',
  );
});

test('static references report missing actions but ignore literal text, quoting and dynamic names', () => {
  const source = text({
    Existing: leaf,
    Use: {
      type: 'Compose',
      inputs: [
        "@outputs('existing')",
        "@outputs('Missing')",
        "Text @{body('Absent')}",
        "plain outputs('NotAnExpression')",
        "@@outputs('Escaped')",
        "@@{outputs('AlsoEscaped')}",
        "@concat('outputs(''Quoted'')', outputs('Missing2'))",
        "@outputs(parameters('dynamic'))",
        "@myoutputs('NotAFunction')",
        "@outputs('uncertain''quote')",
        "@{body('unfinished')",
      ],
      metadata: { text: "@outputs('NotExecutable')" },
    },
  });
  const result = analyzeDefinition(source);
  assert.deepEqual(
    result.issues.map((issue) => issue.subject),
    ['Missing', 'Absent', 'Missing2'],
  );
  for (const issue of result.issues)
    assert.match(source.slice(issue.span.start, issue.span.end), /^(outputs|body)\('/);
});
test('trigger expressions are checked and nested owners do not duplicate references', () => {
  const definition = JSON.parse(
    text({
      Container: {
        type: 'If',
        expression: "@outputs('MissingParent')",
        actions: {
          Nested: { type: 'Compose', inputs: "@outputs('MissingNested')" },
        },
        else: { actions: {} },
      },
    }),
  );
  definition.triggers.Start = {
    type: 'Request',
    conditions: ["@equals(outputs('MissingTrigger'), 1)"],
  };
  const result = analyzeDefinition(JSON.stringify(definition));
  assert.deepEqual(
    result.issues.map((issue) => [issue.subject, issue.action.name]),
    [
      ['MissingTrigger', 'Start'],
      ['MissingParent', 'Container'],
      ['MissingNested', 'Nested'],
    ],
  );
});
test('variable checks combine static expressions and mutation names without inferring branch execution order', () => {
  const result = analyzeDefinition(
    text({
      Use: { type: 'SetVariable', inputs: { name: 'VALUE', value: "@variables('Missing')" } },
      Initial: {
        type: 'InitializeVariable',
        inputs: { variables: [{ name: 'Value', type: 'string' }] },
      },
      Duplicate: {
        type: 'InitializeVariable',
        inputs: { variables: [{ name: 'value', type: 'string' }] },
      },
      Mutate: { type: 'AppendToArrayVariable', inputs: { name: 'Undeclared' } },
      Dynamic: { type: 'SetVariable', inputs: { name: "@parameters('name')" } },
    }),
  );
  assert.deepEqual(
    result.issues.map((issue) => [issue.code, issue.subject]),
    [
      ['VARIABLE_DUPLICATE_INITIALIZATION', 'value'],
      ['VARIABLE_NOT_INITIALIZED', 'Undeclared'],
      ['VARIABLE_NOT_INITIALIZED', 'Missing'],
    ],
  );
});
test('reference spans remain exact across JSON Unicode escapes and surrogate pairs', () => {
  const source = text({ Use: { type: 'Compose', inputs: "ไทย😀 @{outputs('Missing')}" } }).replace(
    'ไทย',
    '\\u0e44\\u0e17\\u0e22',
  );
  const result = analyzeDefinition(source);
  assert.equal(result.issues.length, 1);
  const span = result.issues[0].span;
  assert.equal(source.slice(span.start, span.end), "outputs('Missing')");
});

test('unused-variable advice requires a provably static document and points to its declaration', () => {
  const initial = {
    type: 'InitializeVariable',
    inputs: { variables: [{ name: 'Kept/~', type: 'string' }] },
  };
  const findings = (other) => analyzeDefinition(text({ Initial: initial, ...other }));
  const result = findings({
    Literal: {
      type: 'Compose',
      inputs: [
        "variables('Kept/~')",
        "@@variables('Kept/~')",
        "@concat('variables(''Kept/~'')', 'text')",
      ],
    },
  });
  assert.deepEqual(
    result.issues.map((issue) => [issue.code, issue.subject]),
    [['VARIABLE_UNUSED', 'Kept/~']],
  );
  assert.equal(
    JSON.parse(result.text.slice(result.issues[0].span.start, result.issues[0].span.end)),
    'Kept/~',
  );
  for (const action of [
    { type: 'Compose', inputs: "@variables('kept/~')" },
    { type: 'SetVariable', inputs: { name: 'KEPT/~', value: 'used' } },
    { type: 'Compose', inputs: "@variables(parameters('name'))" },
    { type: 'Compose', inputs: "@variables('It''s uncertain')" },
    { type: 'SetVariable', inputs: { name: "@parameters('name')" } },
    { type: 'Compose', inputs: "Text @{variables('unfinished')" },
    { type: 'Compose', inputs: "@concat('unfinished" },
    { type: 'Compose', metadata: { future: "@variables('Kept/~')" } },
    { type: 'FutureContainer', actions: { Hidden: { inputs: "@variables('Kept/~')" } } },
  ])
    assert.equal(
      findings({ Use: action }).issues.filter((issue) => issue.code === 'VARIABLE_UNUSED').length,
      0,
      JSON.stringify(action),
    );
  const duplicate = findings({
    Duplicate: initial,
    Use: { type: 'Compose', inputs: "@variables(parameters('name'))" },
  });
  assert.deepEqual(
    duplicate.issues.map((issue) => issue.code),
    ['VARIABLE_DUPLICATE_INITIALIZATION'],
  );
});
test('shadowed duplicate object and array values do not create stale reference findings', () => {
  for (const old of ['{"hidden":"@outputs(\'Missing\')"}', '["@outputs(\'Missing\')"]']) {
    const source =
      '{"$schema":"x","contentVersion":"1","triggers":{},"actions":{"Use":{"type":"Compose","inputs":' +
      old +
      ',"inputs":"retained"}}}';
    const result = analyzeDefinition(source);
    assert.deepEqual(result.issues, []);
    assert.equal(result.actions[0].value.inputs, 'retained');
  }
});
