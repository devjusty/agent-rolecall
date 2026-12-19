import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ScanContext } from '../src/model.js';
import { scan } from '../src/scan.js';
import { managedAdapter } from '../src/sources/managed.js';

function context(files: Record<string, string>, env: NodeJS.ProcessEnv = {}, platform: NodeJS.Platform = 'linux'): ScanContext {
  const normalize = (path: string) => path.replaceAll('\\', '/');
  const children = (path: string): string[] => {
    path = normalize(path);
    const prefix = path.endsWith('/') ? path : `${path}/`;
    return [
      ...new Set(
        Object.keys(files)
          .filter(file => file.startsWith(prefix))
          .map(file => file.slice(prefix.length).split('/')[0]),
      ),
    ];
  };
  return {
    home: '/home/a',
    cwd: '/work',
    platform,
    env,
    fs: {
      async stat(path) {
        path = normalize(path);
        return path in files ? { value: 'file' } : children(path).length ? { value: 'directory' } : {};
      },
      async readText(path) {
        path = normalize(path);
        return path in files ? { value: files[path] } : {};
      },
      async list(path) {
        path = normalize(path);
        const names = children(path);
        return names.length ? { value: names } : {};
      },
      async links() {
        return {};
      },
      async findOnPath() {
        return [];
      },
    },
    probe: {
      async run() {
        return { stdout: '', error: 'unavailable' };
      },
    },
  };
}
const nvm = (version: string, name: string) => `/home/a/.nvm/versions/node/${version}/lib/node_modules/${name}/package.json`;

test('nvm install is reported via npm', async () => {
  const result = await managedAdapter.scan(
    context({ [nvm('v22.1.0', '@anthropic-ai/claude-code')]: '{"name":"@anthropic-ai/claude-code","version":"1.0.5"}' }),
  );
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
  const result = await managedAdapter.scan(context({ [path]: '{"version":"0.5.0"}' }));
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
});

test('NVM_DIR override replaces the default root', async () => {
  const files = {
    '/opt/nvm/versions/node/v22.0.0/lib/node_modules/opencode-ai/package.json': '{"version":"1.0.0"}',
    [nvm('v22.0.0', '@openai/codex')]: '{"version":"2.0.0"}',
  };
  const result = await managedAdapter.scan(context(files, { NVM_DIR: '/opt/nvm' }));
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
});

test('two node versions that disagree leave the version unset', async () => {
  const files = {
    [nvm('v20.0.0', 'opencode-ai')]: '{"version":"1.0.0"}',
    [nvm('v22.0.0', 'opencode-ai')]: '{"version":"1.1.0"}',
  };
  const report = await scan(context(files), [managedAdapter]);
  assert.equal(report.tools.length, 1);
  assert.equal(report.tools[0].version, undefined);
});

test('non-catalog packages are ignored', async () => {
  const result = await managedAdapter.scan(context({ [nvm('v22.0.0', 'lodash')]: '{"version":"4.0.0"}' }));
  assert.deepEqual(result, { tools: [], findings: [] });
});

test('malformed package.json yields a warning and no tool', async () => {
  for (const text of ['{', '{"version":123}', `{"version":"${'9'.repeat(200)}"}`]) {
    const result = await managedAdapter.scan(context({ [nvm('v22.0.0', 'opencode-ai')]: text }));
    assert.equal(result.tools.length, 0, text);
    assert.deepEqual(
      result.findings.map(f => [f.code, f.severity]),
      [['malformed-package-metadata', 'warning']],
      text,
    );
  }
});

test('missing roots are silent', async () => {
  assert.deepEqual(await managedAdapter.scan(context({})), { tools: [], findings: [] });
});

const lock = (name: string, version: string) =>
  `lockfileVersion: '9.0'\n\nimporters:\n\n  .:\n    dependencies:\n      '${name}':\n        specifier: ^0.1.0\n        version: ${version}\n\npackages:\n`;
const pnpmFiles = (
  dir = '/home/a/.local/share/pnpm/global/5',
  version: string | null = '0.1.2',
  deps = '{"@openai/codex":"^0.1.0","lodash":"1"}',
) => ({
  [`${dir}/package.json`]: `{"dependencies":${deps}}`,
  ...(version !== null ? { [`${dir}/pnpm-lock.yaml`]: lock('@openai/codex', version) } : {}),
});

test('pnpm 10 global package is reported via pnpm with the lockfile version', async () => {
  const result = await managedAdapter.scan(context(pnpmFiles()));
  assert.equal(result.tools.length, 1);
  assert.equal(result.tools[0].id, 'codex');
  assert.deepEqual(result.tools[0].installSources, ['pnpm']);
  assert.equal(result.tools[0].version, '0.1.2');
});

test('pnpm 11 nested install directories are found', async () => {
  const result = await managedAdapter.scan(context(pnpmFiles('/home/a/.local/share/pnpm/global/v11/3dfa-18ee-1')));
  assert.equal(result.tools[0].id, 'codex');
  assert.equal(result.tools[0].version, '0.1.2');
});

test('pnpm lockfile peer suffix is stripped from the version', async () => {
  const result = await managedAdapter.scan(context(pnpmFiles(undefined, '0.1.2(react@18.0.0)(zod@3.0.0)')));
  assert.equal(result.tools[0].version, '0.1.2');
});

test('pnpm package without a lockfile has no version', async () => {
  const result = await managedAdapter.scan(context(pnpmFiles(undefined, null)));
  assert.equal(result.tools[0].id, 'codex');
  assert.equal(result.tools[0].version, undefined);
});

test('PNPM_HOME override replaces the default root', async () => {
  const files = pnpmFiles('/opt/pnpm/global/5');
  assert.equal((await managedAdapter.scan(context(files, { PNPM_HOME: '/opt/pnpm' }))).tools.length, 1);
  assert.equal((await managedAdapter.scan(context(files))).tools.length, 0);
});

test('XDG_DATA_HOME is honored for pnpm and fnm, XDG_CONFIG_HOME for nvm', async () => {
  const env = { XDG_DATA_HOME: '/xdg/data', XDG_CONFIG_HOME: '/xdg/config' };
  const files = {
    ...pnpmFiles('/xdg/data/pnpm/global/5'),
    '/xdg/data/fnm/node-versions/v20.0.0/installation/lib/node_modules/opencode-ai/package.json': '{"version":"1.0.0"}',
    '/xdg/config/nvm/versions/node/v20.0.0/lib/node_modules/@anthropic-ai/claude-code/package.json': '{"version":"1.0.0"}',
  };
  const ids = (await managedAdapter.scan(context(files, env))).tools.map(tool => tool.id).sort();
  assert.deepEqual(ids, ['claude-code', 'codex', 'opencode']);
});

test('a version that sorts late in a large pnpm store is still reported', async () => {
  const filler = Object.fromEntries(
    Array.from({ length: 400 }, (_, n) => [`/home/a/.local/share/pnpm/global/5/node_modules/.pnpm/a${n}@1.0.0/package.json`, '{}']),
  );
  const result = await managedAdapter.scan(context({ ...filler, ...pnpmFiles() }));
  assert.equal(result.tools[0].version, '0.1.2');
});

test('invalid pnpm global package.json yields a warning', async () => {
  const result = await managedAdapter.scan(context({ '/home/a/.local/share/pnpm/global/5/package.json': '{' }));
  assert.equal(result.tools.length, 0);
  assert.deepEqual(
    result.findings.map(f => f.code),
    ['malformed-package-metadata'],
  );
});

test('non-object pnpm dependencies yield a warning', async () => {
  const result = await managedAdapter.scan(context(pnpmFiles(undefined, null, '["@openai/codex"]')));
  assert.equal(result.tools.length, 0);
  assert.deepEqual(
    result.findings.map(f => f.code),
    ['malformed-package-metadata'],
  );
});

test('unreadable roots and files are reported as unreadable, not malformed', async () => {
  const base = context({});
  const failing: ScanContext = {
    ...base,
    fs: {
      ...base.fs,
      async list() {
        return { error: 'unreadable' as const };
      },
      async readText() {
        return { error: 'too-large' as const };
      },
    },
  };
  const result = await managedAdapter.scan(failing);
  assert.equal(result.tools.length, 0);
  assert.ok(result.findings.length > 0);
  assert.ok(result.findings.every(f => f.code === 'package-source-unreadable' && f.severity === 'info'));
});
