// @ts-expect-error Monaco does not publish declarations for its shared tab focus mode.
import { TabFocus } from 'monaco-editor/editor/browser/config/tabFocus.js';
import * as monaco from 'monaco-editor/editor/editor.api.js';
import 'monaco-editor/editor/browser/coreCommands.js';
import 'monaco-editor/editor/contrib/find/browser/findController.js';
import 'monaco-editor/editor/contrib/clipboard/browser/clipboard.js';
import 'monaco-editor/editor/contrib/folding/browser/folding.js';
import 'monaco-editor/editor/contrib/hover/browser/hoverContribution.js';
import 'monaco-editor/editor/contrib/stickyScroll/browser/stickyScrollContribution.js';
import 'monaco-editor/editor/contrib/toggleTabFocusMode/browser/toggleTabFocusMode.js';
// Side-by-side diff navigation uses this lazily instantiated service too.
import 'monaco-editor/editor/contrib/documentSymbols/browser/outlineModel.js';
// Register JSON mode's lazy services before the first editor freezes the service collection.
import 'monaco-editor/editor/contrib/codelens/browser/codeLensCache.js';
import 'monaco-editor/editor/common/services/treeViewsDndService.js';
import 'monaco-editor/editor/contrib/suggest/browser/suggestMemory.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import JsonWorker from 'monaco-editor/languages/features/json/json.worker.js?worker';
import { jsonDefaults } from 'monaco-editor/languages/features/json/register.js';
import type { SourceSpan } from '../../../core/analysis.js';
import { i18n } from '../../i18n/index.js';
import type { EditorController } from './controller.js';
import './diagnostics.css';

(self as typeof self & { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
  getWorker: (_, label) => (label === 'json' ? new JsonWorker() : new EditorWorker()),
};
jsonDefaults.setDiagnosticsOptions({
  validate: true,
  allowComments: false,
  trailingCommas: 'error',
  enableSchemaRequest: false,
  schemaRequest: 'ignore',
});
monaco.editor.defineTheme('flowslate', {
  base: 'vs',
  inherit: true,
  rules: [],
  colors: {
    'diffEditor.removedLineBackground': '#fff0f0',
    'diffEditor.removedTextBackground': '#ffcccc60',
    'diffEditor.insertedLineBackground': '#f2f8ec',
    'diffEditor.insertedTextBackground': '#cce6ad60',
  },
});

export function bindDiagnostics(editor: monaco.editor.ICodeEditor, controller: EditorController) {
  const model = controller.modified;
  const keys = editor.createDecorationsCollection();
  const range = ({ start, end }: SourceSpan) =>
    monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(end));

  function updateMarkers() {
    const markers = controller.analysis.issues.map((issue) => ({
      ...range(issue.span),
      message: i18n.t(`assist.${issue.code}`, { subject: issue.subject }),
      severity:
        issue.code === 'VARIABLE_UNUSED'
          ? monaco.MarkerSeverity.Warning
          : monaco.MarkerSeverity.Error,
      source: 'FlowSlate',
    }));
    monaco.editor.setModelMarkers(model, 'flowslate', markers);
  }

  function refresh() {
    const analysis = controller.analysis;
    const decorations: monaco.editor.IModelDeltaDecoration[] = [];
    if (analysis.ok) {
      for (const path of ['/parameters', '/triggers', '/actions']) {
        const span = analysis.source.keys.get(path);
        if (span)
          decorations.push({
            range: range(span),
            options: { inlineClassName: 'flowslate-structure' },
          });
      }
      for (const action of analysis.actions)
        decorations.push({
          range: range(action.span),
          options: { inlineClassName: 'flowslate-action' },
        });
    }
    keys.set(decorations);
    updateMarkers();
  }

  refresh();
  const subscription = model.onDidChangeContent(refresh);
  i18n.on('languageChanged', updateMarkers);
  return () => {
    subscription.dispose();
    i18n.off('languageChanged', updateMarkers);
    keys.clear();
    monaco.editor.setModelMarkers(model, 'flowslate', []);
  };
}

export { monaco, TabFocus };
