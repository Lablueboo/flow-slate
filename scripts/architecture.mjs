import { readdir, readFile } from 'node:fs/promises';
import { builtinModules, createRequire } from 'node:module';
import path from 'node:path';

const ts = createRequire(import.meta.url)('typescript');
const root = process.cwd();
const allowed = {
  core: ['core'],
  contracts: ['core', 'contracts'],
  server: ['core', 'contracts', 'server'],
  web: ['core', 'contracts', 'web'],
};
const problems = [];
const builtins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
async function walk(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...(await walk(name)));
    else if (/\.(ts|tsx)$/.test(name)) result.push(name);
  }
  return result;
}
for (const filename of await walk(path.join(root, 'src'))) {
  const relative = path.relative(root, filename).split(path.sep).join('/');
  const owner = relative.split('/')[1];
  const text = await readFile(filename, 'utf8');
  const tree = ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, true);
  const problem = (message) => problems.push(`${relative}: ${message}`);
  if (!Object.hasOwn(allowed, owner)) problem('source file has no declared owner');
  function inspectImport(specifier) {
    if (/^(?:https?:|\/\/)/.test(specifier)) {
      problem('remote import');
      return;
    }
    if (specifier.startsWith('.')) {
      const target = path
        .relative(root, path.resolve(path.dirname(filename), specifier))
        .split(path.sep)
        .join('/');
      const targetOwner = target.split('/')[1];
      if (!target.startsWith('src/') || !allowed[owner]?.includes(targetOwner))
        problem(`boundary import ${specifier}`);
      const feature = /^src\/web\/features\/([^/]+)\//.exec(target)?.[1];
      const ownFeature = /^src\/web\/features\/([^/]+)\//.exec(relative)?.[1];
      if (
        feature &&
        feature !== ownFeature &&
        !/^src\/web\/features\/[^/]+\/index\.(?:js|ts)$/.test(target)
      )
        problem(`use feature public index: ${specifier}`);
    } else if (owner === 'core') problem(`core external dependency ${specifier}`);
    else if (owner === 'contracts' && specifier !== 'zod')
      problem(`contract external dependency ${specifier}`);
    else if (owner === 'web' && builtins.has(specifier))
      problem(`browser Node import ${specifier}`);
    if (specifier === 'vite' && relative !== 'src/server/development.ts')
      problem('Vite may only enter the development composition');
  }
  function visit(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      inspectImport(node.moduleSpecifier.text);
    if (ts.isCallExpression(node)) {
      if (
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        ts.isStringLiteral(node.arguments[0])
      )
        inspectImport(node.arguments[0].text);
      const isFetch =
        (ts.isIdentifier(node.expression) && node.expression.text === 'fetch') ||
        (ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'fetch');
      if (owner === 'web' && isFetch && relative !== 'src/web/api/client.ts')
        problem('browser fetch belongs to api/client.ts');
    }
    if (
      ts.isStringLiteral(node) &&
      node.text.startsWith('/api/') &&
      relative !== 'src/contracts/protocol.ts'
    )
      problem('API paths belong to contracts/protocol.ts');
    ts.forEachChild(node, visit);
  }
  visit(tree);
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else console.log('Source ownership boundaries verified.');
