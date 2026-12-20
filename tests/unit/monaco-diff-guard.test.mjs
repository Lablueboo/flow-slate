import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { guardMonacoDiffVersions } from '../../scripts/monaco-diff-guard.mjs';

test('Monaco compatibility transform fails closed when upstream source changes', () => {
  const plugin = guardMonacoDiffVersions();
  plugin.configResolved({ command: 'build' });
  assert.throws(() => plugin.buildEnd(), /was not applied/);
  assert.throws(
    () =>
      plugin.transform(
        'changed upstream source',
        '/monaco-editor/esm/vs/editor/browser/widget/diffEditor/diffEditorViewModel.js',
      ),
    /no longer matches/,
  );
});

test('stale Monaco diff is discarded and the current version is recomputed after undo', async () => {
  globalThis.customElements = { get: () => true };
  globalThis.HTMLElement = class {};
  globalThis.window = Object.assign(new EventTarget(), {
    document: new EventTarget(),
    location: { href: 'http://localhost/' },
  });
  register(new URL('./fixtures/monaco-diff-loader.mjs', import.meta.url));
  const { DiffEditorViewModel } = await import(
    'monaco-editor/editor/browser/widget/diffEditor/diffEditorViewModel.js'
  );
  const { Emitter } = await import('../../node_modules/monaco-editor/esm/vs/base/common/event.js');
  const { observableValue } = await import(
    '../../node_modules/monaco-editor/esm/vs/base/common/observableInternal/observables/observableValue.js'
  );
  const { LineRange } = await import('monaco-editor/editor/common/core/ranges/lineRange.js');
  const { DetailedLineRangeMapping } = await import(
    'monaco-editor/editor/common/diff/rangeMapping.js'
  );
  const value = (entry) => observableValue('test', entry);
  const makeModel = (count) => {
    const changed = new Emitter();
    return {
      count,
      version: 1,
      disposed: false,
      onDidChangeContent: changed.event,
      isDisposed() {
        return this.disposed;
      },
      getLineCount() {
        return this.count;
      },
      getVersionId() {
        if (this.disposed) throw new Error('Model is disposed!');
        return this.version;
      },
      getDecorationRange() {
        return undefined;
      },
      deltaDecorations() {
        return [];
      },
      undo() {
        this.count--;
        this.version++;
        changed.fire({ changes: [] });
      },
    };
  };
  const makeOptions = () => ({
    hideUnchangedRegions: value(false),
    hideUnchangedRegionsMinimumLineCount: value(3),
    hideUnchangedRegionsContextLineCount: value(3),
    diffAlgorithm: value('advanced'),
    ignoreTrimWhitespace: value(true),
    maxComputationTimeMs: value(5000),
    showMoves: value(false),
  });
  for (const side of ['original', 'modified']) {
    const original = makeModel(side === 'original' ? 551 : 550);
    const modified = makeModel(side === 'modified' ? 551 : 550);
    const changed = new Emitter();
    let release;
    let computations = 0;
    const deferred = new Promise((resolve) => {
      release = resolve;
    });
    const instance = new DiffEditorViewModel({ original, modified }, makeOptions(), {
      createDiffProvider: () => ({
        onDidChange: changed.event,
        computeDiff: async () =>
          ++computations === 1
            ? deferred
            : { changes: [], moves: [], identical: true, quitEarly: false },
      }),
    });
    try {
      (side === 'original' ? original : modified).undo();
      const empty = new LineRange(551, 551);
      const inserted = new LineRange(551, 552);
      release({
        changes: [
          new DetailedLineRangeMapping(
            side === 'original' ? inserted : empty,
            side === 'modified' ? inserted : empty,
          ),
        ],
        moves: [],
        identical: false,
        quitEarly: false,
      });
      await new Promise((resolve) => setTimeout(resolve, 10));
      assert.equal(instance.isDiffUpToDate.get(), false, side);
      assert.equal(computations, 1, side);
      const deadline = Date.now() + 3000;
      while (!instance.isDiffUpToDate.get() && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 20));
      assert.equal(computations, 2, side);
      assert.equal(instance.diff.get()?.identical, true, side);
      assert.equal(instance.isDiffUpToDate.get(), true, side);
    } finally {
      instance.dispose();
    }
  }
  for (const side of ['original', 'modified']) {
    const original = makeModel(550);
    const modified = makeModel(550);
    const changed = new Emitter();
    let computations = 0;
    const instance = new DiffEditorViewModel({ original, modified }, makeOptions(), {
      createDiffProvider: () => ({
        onDidChange: changed.event,
        computeDiff: async () => {
          computations++;
          return { changes: [], moves: [], identical: true, quitEarly: false };
        },
      }),
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 10));
      modified.undo();
      (side === 'original' ? original : modified).disposed = true;
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert.equal(computations, 1, side);
    } finally {
      instance.dispose();
    }
  }
  for (const side of ['original', 'modified']) {
    const original = makeModel(550);
    const modified = makeModel(550);
    const changed = new Emitter();
    let release;
    let computations = 0;
    const deferred = new Promise((resolve) => {
      release = resolve;
    });
    const instance = new DiffEditorViewModel({ original, modified }, makeOptions(), {
      createDiffProvider: () => ({
        onDidChange: changed.event,
        computeDiff: async () => {
          computations++;
          return deferred;
        },
      }),
    });
    try {
      (side === 'original' ? original : modified).disposed = true;
      release({ changes: [], moves: [], identical: true, quitEarly: false });
      await new Promise((resolve) => setTimeout(resolve, 20));
      assert.equal(computations, 1, side);
      assert.equal(instance.isDiffUpToDate.get(), false, side);
    } finally {
      instance.dispose();
    }
  }
});
