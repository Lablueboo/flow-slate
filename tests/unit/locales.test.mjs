import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { TRANSPORT_ERRORS } from '../../.cache/node/contracts/protocol.js';
import { DEFINITION_ISSUES } from '../../.cache/node/core/definition.js';
import { reportStartup } from '../../.cache/node/server/startup.js';
import { en } from '../../.cache/node/web/i18n/en.js';
import { ja } from '../../.cache/node/web/i18n/ja.js';
import {
  DEFAULT_LOCALE,
  isLocale,
  readLocale,
  saveLocale,
} from '../../.cache/node/web/i18n/locales.js';
import { th } from '../../.cache/node/web/i18n/th.js';

const placeholders = (text) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
for (const [locale, messages] of Object.entries({ ja, th, en })) {
  test(`${locale}: complete keys, nonempty text, matching interpolation`, () => {
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(ja).sort());
    for (const key of Object.keys(ja)) {
      assert.ok(messages[key].trim(), key);
      assert.deepEqual(placeholders(messages[key]), placeholders(ja[key]), key);
    }
    for (const code of [...DEFINITION_ISSUES, ...TRANSPORT_ERRORS])
      assert.ok(messages[`error.${code}`], code);
  });
}
test('Japanese default; only explicit supported preferences change it', () => {
  assert.equal(DEFAULT_LOCALE, 'ja');
  for (const value of ['ja', 'th', 'en'])
    assert.equal(
      readLocale(() => ({ getItem: () => value })),
      value,
    );
  for (const value of [null, '', 'fr', 'constructor'])
    assert.equal(
      readLocale(() => ({ getItem: () => value })),
      'ja',
    );
  assert.equal(isLocale(undefined), false);
});
test('storage getter failures do not prevent startup or language use', () => {
  const unavailable = () => {
    throw new Error('storage blocked');
  };
  assert.equal(readLocale(unavailable), 'ja');
  assert.equal(saveLocale(unavailable, 'th'), false);
  let written;
  assert.equal(
    saveLocale(
      () => ({
        setItem: (key, value) => {
          written = [key, value];
        },
      }),
      'th',
    ),
    true,
  );
  assert.deepEqual(written, ['flowslate:locale', 'th']);
});

test('the launcher uses identical ASCII English messages for every language setting', async () => {
  const catalogs = JSON.parse(
    await readFile(new URL('../../scripts/launcher-messages.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(Object.keys(catalogs).sort(), ['en', 'ja', 'th']);
  const keys = Object.keys(catalogs.ja).sort();
  const fields = (text) => [...text.matchAll(/\{(\d+)\}/g)].map((match) => match[1]).sort();
  for (const catalog of Object.values(catalogs)) {
    assert.deepEqual(Object.keys(catalog).sort(), keys);
    assert.deepEqual(catalog, catalogs.en);
    for (const key of keys) {
      assert.equal(typeof catalog[key], 'string', key);
      assert.ok(catalog[key].trim(), key);
      assert.match(catalog[key], /^[\x20-\x7e]+$/, key);
      assert.deepEqual(fields(catalog[key]), fields(catalogs.ja[key]), key);
    }
  }
});

test('startup errors use ASCII English regardless of language preference', () => {
  const originalError = console.error;
  const originalLanguage = process.env.FLOWSLATE_LANGUAGE;
  const lines = [];
  try {
    console.error = (line) => lines.push(line);
    for (const language of ['ja', 'th', 'en']) {
      process.env.FLOWSLATE_LANGUAGE = language;
      reportStartup('PORT_INVALID');
    }
  } finally {
    console.error = originalError;
    if (originalLanguage === undefined) delete process.env.FLOWSLATE_LANGUAGE;
    else process.env.FLOWSLATE_LANGUAGE = originalLanguage;
  }
  assert.equal(new Set(lines).size, 1);
  assert.match(lines[0], /^\[PORT_INVALID\] [\x20-\x7e]+$/);
});

test('single Start FlowSlate.cmd uses ASCII English for all language settings', {
  skip: process.platform !== 'win32',
}, async () => {
  const catalogs = JSON.parse(
    await readFile(new URL('../../scripts/launcher-messages.json', import.meta.url), 'utf8'),
  );
  const directory = await mkdtemp(path.join(tmpdir(), 'FlowSlate 起動 ไทย '));
  try {
    await mkdir(path.join(directory, 'scripts'));
    await cp('Start FlowSlate.cmd', path.join(directory, 'Start FlowSlate.cmd'));
    await cp('scripts/start.ps1', path.join(directory, 'scripts/start.ps1'));
    await cp(
      'scripts/launcher-messages.json',
      path.join(directory, 'scripts/launcher-messages.json'),
    );
    const launcher = path.join(directory, 'Start FlowSlate.cmd');
    const invoke = (extraArgs, env) =>
      spawnSync(
        process.env.ComSpec ?? 'cmd.exe',
        ['/d', '/s', '/c', `""${launcher}"${extraArgs ? ` ${extraArgs}` : ''}"`],
        {
          input: '\r\n',
          encoding: 'utf8',
          env,
          windowsVerbatimArguments: true,
          timeout: 15_000,
        },
      );

    for (const locale of ['ja', 'th', 'en']) {
      const viaEnv = invoke('', { ...process.env, FLOWSLATE_LANGUAGE: locale });
      assert.equal(viaEnv.status, 1);
      assert.ok(viaEnv.stdout.includes(catalogs[locale].incomplete), locale);
      assert.ok(viaEnv.stdout.includes(catalogs[locale].failed), locale);
      assert.match(viaEnv.stdout, /^[\x20-\x7e\r\n]*$/);
    }

    const argWins = invoke('-Language th', { ...process.env, FLOWSLATE_LANGUAGE: 'en' });
    assert.equal(argWins.status, 1);
    assert.ok(argWins.stdout.includes(catalogs.th.incomplete));

    const defaultRun = invoke('', { ...process.env, FLOWSLATE_LANGUAGE: '' });
    assert.equal(defaultRun.status, 1);
    assert.ok(
      ['ja', 'th', 'en'].some((locale) => defaultRun.stdout.includes(catalogs[locale].incomplete)),
    );

    const catalogPath = path.join(directory, 'scripts/launcher-messages.json');
    await rm(catalogPath);
    const missing = invoke('-NoBrowser', process.env);
    assert.equal(missing.status, 1);
    assert.match(missing.stdout, /^[\x20-\x7e\r\n]*$/);
    assert.equal(missing.stderr, '');
    assert.ok(!missing.stdout.includes(directory));
    await writeFile(catalogPath, '{ invalid secret data');
    const invalid = invoke('-NoBrowser', process.env);
    assert.equal(invalid.status, 1);
    assert.match(invalid.stdout, /^[\x20-\x7e\r\n]*$/);
    assert.equal(invalid.stderr, '');
    assert.ok(!invalid.stdout.includes('secret'));

    await cp('scripts/launcher-messages.json', catalogPath);
    await mkdir(path.join(directory, 'dist/server'), { recursive: true });
    await writeFile(path.join(directory, 'dist/server/main.mjs'), '');
    await writeFile(
      path.join(directory, 'scripts/ensure-tools.ps1'),
      "\ufeffthrow 'synthetic-secret-user@example.test'\r\n",
    );
    const unexpected = invoke('-NoBrowser', process.env);
    assert.equal(unexpected.status, 1);
    assert.match(unexpected.stdout, /^[\x20-\x7e\r\n]*$/);
    assert.equal(unexpected.stderr, '');
    assert.ok(!unexpected.stdout.includes('synthetic-secret'));
    assert.ok(!unexpected.stdout.includes(directory));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('first-run CLI validation never forwards native stderr', {
  skip: process.platform !== 'win32',
}, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'FlowSlate mock tools '));
  try {
    await mkdir(path.join(directory, 'scripts'));
    await cp('scripts/ensure-tools.ps1', path.join(directory, 'scripts/ensure-tools.ps1'));
    await cp(
      'scripts/launcher-messages.json',
      path.join(directory, 'scripts/launcher-messages.json'),
    );
    await cp('runtime.json', path.join(directory, 'runtime.json'));
    const pins = JSON.parse(await readFile('runtime.json', 'utf8'));
    const nodeDir = path.join(directory, '.runtime', `node-v${pins.node}-win-x64`);
    await mkdir(nodeDir, { recursive: true });
    await writeFile(path.join(nodeDir, 'node.exe'), 'synthetic');
    await writeFile(path.join(nodeDir, '.complete'), 'synthetic');
    const script = `
$ErrorActionPreference = 'Stop'
$env:PROCESSOR_ARCHITECTURE = 'AMD64'
$env:PROCESSOR_ARCHITEW6432 = ''
function Invoke-WebRequest { param([switch]$UseBasicParsing, $Uri, $OutFile, $TimeoutSec) [IO.File]::WriteAllText($OutFile, 'synthetic') }
function Expand-Archive {
    param($LiteralPath, $DestinationPath)
    New-Item -ItemType Directory -Path (Join-Path $DestinationPath 'bin') -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $DestinationPath 'python.exe'), 'synthetic')
    $nl = [Environment]::NewLine
    $cmd = '@echo off' + $nl + 'echo synthetic-secret 1>&2' + $nl + 'if "%FLOWSLATE_TEST_FAIL%"=="1" exit /b 1' + $nl + 'echo {"azure-cli":"${pins.azureCli}"}' + $nl + 'exit /b 0' + $nl
    [IO.File]::WriteAllText((Join-Path $DestinationPath 'bin/az.cmd'), $cmd)
}
function Get-AuthenticodeSignature { param($LiteralPath) [pscustomobject]@{ Status = 'Valid'; SignerCertificate = [pscustomobject]@{ Subject = 'Microsoft'; Issuer = 'Microsoft' } } }
function Get-FileHash { param($LiteralPath, $Algorithm) [pscustomobject]@{ Hash = 'synthetic' } }
try { $result = & (Join-Path $env:FLOWSLATE_TEST_ROOT 'scripts/ensure-tools.ps1') -Language en }
catch { if ($env:FLOWSLATE_TEST_FAIL -eq '1' -and $_.Exception.Message -ceq $env:FLOWSLATE_EXPECTED) { Write-Output 'MOCK_EXPECTED_FAIL'; exit 0 }; throw }
if (-not $result.az) { exit 2 }
Write-Output 'MOCK_OK'
`;
    const harness = path.join(directory, 'test.ps1');
    await writeFile(harness, `\ufeff${script.replace(/\r?\n/g, '\r\n')}`);
    const expected = JSON.parse(await readFile('scripts/launcher-messages.json', 'utf8')).en
      .cliIntegrity;
    for (const failure of [true, false]) {
      const result = spawnSync(
        'powershell.exe',
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          harness,
        ],
        {
          env: {
            ...process.env,
            FLOWSLATE_TEST_ROOT: directory,
            FLOWSLATE_OPEN_BROWSER: '0',
            FLOWSLATE_TEST_FAIL: failure ? '1' : '',
            FLOWSLATE_EXPECTED: expected,
          },
          encoding: 'utf8',
          timeout: 15_000,
        },
      );
      assert.equal(result.status, 0, result.stderr + result.stdout);
      assert.match(result.stdout, failure ? /MOCK_EXPECTED_FAIL/ : /MOCK_OK/);
      assert.doesNotMatch(result.stdout + result.stderr, /synthetic-secret/);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
