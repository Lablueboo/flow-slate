// Monaco 0.58 can apply an asynchronous diff after either model has changed.
// Its content-change debounce already requests a new diff; discard only stale
// results before they reach Monaco's line-range bookkeeping.
export function guardMonacoDiffVersions() {
  let building = false;
  let patched = false;
  return {
    name: 'flowslate-monaco-diff-version-guard',
    enforce: 'pre',
    configResolved(config) {
      building = config.command === 'build';
    },
    transform(code, id) {
      if (
        !id
          .replaceAll('\\', '/')
          .endsWith('/monaco-editor/esm/vs/editor/browser/widget/diffEditor/diffEditorViewModel.js')
      )
        return;
      const before =
        '            let result = await documentDiffProvider.diffProvider.computeDiff(model.original, model.modified, {';
      const after =
        '            result = normalizeDocumentDiff(result, model.original, model.modified);';
      if (code.split(before).length !== 2 || code.split(after).length !== 2)
        throw new Error('Pinned Monaco diff version guard no longer matches its upstream source.');
      patched = true;
      return {
        code: code
          .replace(
            before,
            `            if (model.original.isDisposed() || model.modified.isDisposed()) {\n                return;\n            }\n            const originalVersion = model.original.getVersionId();\n            const modifiedVersion = model.modified.getVersionId();\n${before}`,
          )
          .replace(
            after,
            `            if (model.original.getVersionId() !== originalVersion || model.modified.getVersionId() !== modifiedVersion) {\n                return;\n            }\n${after}`,
          ),
        map: null,
      };
    },
    buildEnd(error) {
      if (building && !error && !patched)
        throw new Error('Pinned Monaco diff version guard was not applied.');
    },
  };
}
