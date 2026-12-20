import { readFile } from 'node:fs/promises';
import { guardMonacoDiffVersions } from '../../../scripts/monaco-diff-guard.mjs';

const plugin = guardMonacoDiffVersions();
plugin.configResolved({ command: 'build' });

export async function load(url, context, nextLoad) {
  if (url.endsWith('/diffProviderFactoryService.js')) {
    return {
      format: 'module',
      shortCircuit: true,
      source: 'export const IDiffProviderFactoryService = () => {};',
    };
  }
  if (url.endsWith('/diffEditorViewModel.js')) {
    const original = await readFile(new URL(url), 'utf8');
    const transformed = plugin.transform(original, new URL(url).pathname);
    if (!transformed) throw new Error('Monaco version guard was not applied.');
    plugin.buildEnd();
    return { format: 'module', shortCircuit: true, source: transformed.code };
  }
  return nextLoad(url, context);
}
