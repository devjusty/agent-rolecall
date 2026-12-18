import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adapter } from '../src/sources/managed.js';
import { scan } from '../src/scan.js';
import type { ScanContext } from '../src/model.js';

function context(files: Record<string, string>, env: NodeJS.ProcessEnv = {}, platform: NodeJS.Platform = 'linux'): ScanContext {
  const children = (path: string): string[] => {
    const prefix = path.endsWith('/') ? path : `${path}/`;
    return [...new Set(Object.keys(files).filter(file => file.startsWith(prefix)).map(file => file.slice(prefix.length).split('/')[0]))];
  };
  return {
    home: '/home/a', cwd: '/work', platform, env,
    fs: {
      async stat(path) { return path in files ? { value: 'file' } : children(path).length ? { value: 'directory' } : {}; },
      async readText(path) { return path in files ? { value: files[path] } : {}; },
      async list(path) { const names = children(path); return names.length ? { value: names } : {}; },
      async findOnPath() { return []; },
    },
    probe: { async run() { return { stdout: '', error: 'unavailable' }; } },
  };
}
const nvm = (version: string, name: string) => `/home/a/.nvm/versions/node/${version}/lib/node_modules/${name}/package.json`;

test('nvm install is reported via npm', async () => {
  const result = await adapter.scan(context({ [nvm('v22.1.0', '@anthropic-ai/claude-code')]: '{"name":"@anthropic-ai/claude-code","version":"1.0.5"}' }));
  assert.equal(result.tools.length, 1);
  const [tool] = result.tools;
  assert.equal(tool.id, 'claude-code');
  assert.equal(tool.status, 'installed');
  assert.deepEqual(tool.installSources, ['npm']);
  assert.equal(tool.version, '1.0.5');
  assert.equal(tool.evidence[0].kind, 'package');
  assert.deepEqual(result.findings, []);
});

test('fnm install is reported', async () => {
  const path = '/home/a/.local/share/fnm/node-versions/v20.0.0/installation/lib/node_modules/opencode-ai/package.json';
  const result = await adapter.scan(context({ [path]: '{"version":"0.5.0"}' }));
  assert.deepEqual(result.tools.map(tool => tool.id), ['opencode']);
});

test('NVM_DIR override replaces the default root', async () => {
  const files = {
    '/opt/nvm/versions/node/v22.0.0/lib/node_modules/opencode-ai/package.json': '{"version":"1.0.0"}',
    [nvm('v22.0.0', '@openai/codex')]: '{"version":"2.0.0"}',
  };
  const result = await adapter.scan(context(files, { NVM_DIR: '/opt/nvm' }));
  assert.deepEqual(result.tools.map(tool => tool.id), ['opencode']);
});

test('two node versions that disagree leave the version unset', async () => {
  const files = {
    [nvm('v20.0.0', 'opencode-ai')]: '{"version":"1.0.0"}',
    [nvm('v22.0.0', 'opencode-ai')]: '{"version":"1.1.0"}',
  };
  const report = await scan(context(files), [adapter]);
  assert.equal(report.tools.length, 1);
  assert.equal(report.tools[0].version, undefined);
});

test('non-catalog packages are ignored', async () => {
  const result = await adapter.scan(context({ [nvm('v22.0.0', 'lodash')]: '{"version":"4.0.0"}' }));
  assert.deepEqual(result, { tools: [], findings: [] });
});

test('malformed package.json yields a warning and no tool', async () => {
  for (const text of ['{', '{"version":123}', `{"version":"${'9'.repeat(200)}"}`]) {
    const result = await adapter.scan(context({ [nvm('v22.0.0', 'opencode-ai')]: text }));
    assert.equal(result.tools.length, 0, text);
    assert.deepEqual(result.findings.map(f => [f.code, f.severity]), [['malformed-package-metadata', 'warning']], text);
  }
});

test('missing roots are silent', async () => {
  assert.deepEqual(await adapter.scan(context({})), { tools: [], findings: [] });
});

const pnpmRoot = '/home/a/.local/share/pnpm/global/5';
const pnpmFiles = (store: string[] = [], deps = '{"@openai/codex":"^0.1.0","lodash":"1"}') => ({
  [`${pnpmRoot}/package.json`]: `{"dependencies":${deps}}`,
  ...Object.fromEntries(store.map(entry => [`${pnpmRoot}/node_modules/.pnpm/${entry}/package.json`, '{}'])),
});

test('pnpm global package is reported via pnpm with the store version', async () => {
  const result = await adapter.scan(context(pnpmFiles(['@openai+codex@0.1.2'])));
  assert.equal(result.tools.length, 1);
  assert.equal(result.tools[0].id, 'codex');
  assert.deepEqual(result.tools[0].installSources, ['pnpm']);
  assert.equal(result.tools[0].version, '0.1.2');
});

test('pnpm peer suffix is stripped from the version', async () => {
  const result = await adapter.scan(context(pnpmFiles(['@openai+codex@0.1.2_react@18.0.0'])));
  assert.equal(result.tools[0].version, '0.1.2');
});

test('pnpm package without a store entry has no version', async () => {
  const result = await adapter.scan(context(pnpmFiles()));
  assert.equal(result.tools[0].id, 'codex');
  assert.equal(result.tools[0].version, undefined);
});

test('PNPM_HOME override replaces the default root', async () => {
  const files = Object.fromEntries(Object.entries(pnpmFiles(['@openai+codex@0.1.2'])).map(([k, v]) => [k.replace('/home/a/.local/share/pnpm', '/opt/pnpm'), v]));
  assert.equal((await adapter.scan(context(files, { PNPM_HOME: '/opt/pnpm' }))).tools.length, 1);
  assert.equal((await adapter.scan(context(files))).tools.length, 0);
});

test('invalid pnpm global package.json yields a warning', async () => {
  const result = await adapter.scan(context({ [`${pnpmRoot}/package.json`]: '{' }));
  assert.equal(result.tools.length, 0);
  assert.deepEqual(result.findings.map(f => f.code), ['malformed-package-metadata']);
});

test('unreadable roots and files are reported as unreadable, not malformed', async () => {
  const base = context({});
  const failing: ScanContext = { ...base, fs: { ...base.fs,
    async list() { return { error: 'unreadable' as const }; },
    async readText() { return { error: 'too-large' as const }; } } };
  const result = await adapter.scan(failing);
  assert.equal(result.tools.length, 0);
  assert.ok(result.findings.length > 0);
  assert.ok(result.findings.every(f => f.code === 'package-source-unreadable' && f.severity === 'info'));
});
