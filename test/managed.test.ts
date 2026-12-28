import assert from 'node:assert/strict';
import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { delimiter, join, win32 } from 'node:path';
import { test } from 'node:test';
import { createReadonlyFs } from '../src/fs.js';
import type { ScanContext } from '../src/model.js';
import { isCurrent } from '../src/node-current.js';
import { scan } from '../src/scan.js';
import { managedAdapter } from '../src/sources/managed.js';
import { npmAdapter } from '../src/sources/npm.js';
import { pnpmAdapter } from '../src/sources/pnpm.js';
import { makeTempDir } from './helpers.js';

const normalizePath = (path: string) => path.replaceAll('\\', '/');
// A POSIX-context PATH as the host would write it: the host's delimiter, as `findOnPath` and the PATH reader expect.
const posixPath = (...dirs: string[]) => dirs.join(delimiter);

function context(
  files: Record<string, string>,
  env: NodeJS.ProcessEnv = {},
  platform: NodeJS.Platform = 'linux',
  symlinks: Record<string, string> = {},
): ScanContext {
  const children = (path: string): string[] => {
    path = normalizePath(path);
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
        path = normalizePath(path);
        return path in files ? { value: 'file' } : children(path).length ? { value: 'directory' } : {};
      },
      async readText(path) {
        path = normalizePath(path);
        return path in files ? { value: files[path] } : {};
      },
      async list(path) {
        path = normalizePath(path);
        const names = children(path);
        return names.length ? { value: names } : {};
      },
      async links() {
        return {};
      },
      async readLink(path) {
        path = normalizePath(path);
        return path in symlinks ? { value: symlinks[path] } : {};
      },
      async findOnPath() {
        return [];
      },
      async deadLinks() {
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
  assert.equal(tool.installed, true);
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

const fnmPackage = (version: string) =>
  `/home/a/.local/share/fnm/node-versions/${version}/installation/lib/node_modules/opencode-ai/package.json`;

test('nvm and fnm packages name their Node.js install; no PATH leaves active unknown', async () => {
  const files = { [nvm('v22.1.0', 'opencode-ai')]: '{"version":"1.0.0"}', [fnmPackage('v20.0.0')]: '{"version":"1.0.0"}' };
  const result = await managedAdapter.scan(context(files));
  assert.deepEqual(
    result.tools.map(tool => tool.evidence[0].node),
    [
      { manager: 'nvm', version: 'v22.1.0' },
      { manager: 'fnm', version: 'v20.0.0' },
    ],
  );
});

test('active follows the nvm and fnm bin folders on PATH', async () => {
  const files = {
    [nvm('v22.1.0', 'opencode-ai')]: '{"version":"1.0.0"}',
    [nvm('v18.0.0', 'opencode-ai')]: '{"version":"1.0.0"}',
    [fnmPackage('v20.0.0')]: '{"version":"1.0.0"}',
    [fnmPackage('v21.0.0')]: '{"version":"1.0.0"}',
  };
  const PATH = posixPath(
    '/usr/bin',
    '/home/a/.nvm/versions/node/v22.1.0/bin',
    '/home/a/.local/share/fnm/node-versions/v21.0.0/installation/bin',
  );
  const result = await managedAdapter.scan(context(files, { PATH }));
  assert.deepEqual(
    result.tools.map(tool => [tool.evidence[0].node?.version, tool.evidence[0].node?.active]),
    [
      ['v22.1.0', true],
      ['v18.0.0', false],
      ['v20.0.0', false],
      ['v21.0.0', true],
    ],
  );
});

test('an fnm multishell link on PATH marks its version active, also through an alias and a relative target', async () => {
  const files = { [fnmPackage('v20.0.0')]: '{"version":"1.0.0"}', [fnmPackage('v21.0.0')]: '{"version":"1.0.0"}' };
  const shells = '/home/a/.local/state/fnm_multishells';
  const cases: [Record<string, string>, string][] = [
    [{ [`${shells}/1_2`]: '/home/a/.local/share/fnm/node-versions/v20.0.0/installation' }, 'v20.0.0'],
    [
      {
        [`${shells}/1_2`]: '/home/a/.local/share/fnm/aliases/default',
        '/home/a/.local/share/fnm/aliases/default': '../node-versions/v21.0.0/installation',
      },
      'v21.0.0',
    ],
  ];
  for (const [symlinks, active] of cases) {
    const result = await managedAdapter.scan(context(files, { PATH: `${shells}/1_2/bin` }, 'linux', symlinks));
    assert.deepEqual(
      result.tools.filter(tool => tool.evidence[0].node?.active).map(tool => tool.evidence[0].node?.version),
      [active],
    );
  }
});

const miseNode = (version: string, modules = 'lib/node_modules') =>
  `/home/a/.local/share/mise/installs/node/${version}/${modules}/opencode-ai/package.json`;

test('mise Node.js globals are reported via npm with the mise version', async () => {
  const result = await managedAdapter.scan(context({ [miseNode('22.11.0')]: '{"version":"1.0.0"}' }));
  assert.deepEqual(
    result.tools.map(tool => [tool.id, tool.installSources, tool.evidence[0].node]),
    [['opencode', ['npm'], { manager: 'mise', version: '22.11.0' }]],
  );
});

test('mise Node.js on Windows keeps globals in the install folder, which is the folder on PATH', async () => {
  const install = 'C:/Users/a/AppData/Local/mise/installs/node/22.11.0';
  const files = { [`${install}/node_modules/opencode-ai/package.json`]: '{"version":"1.0.0"}' };
  const result = await managedAdapter.scan(context(files, { LOCALAPPDATA: 'C:/Users/a/AppData/Local', PATH: install }, 'win32'));
  assert.deepEqual(
    result.tools.map(tool => tool.evidence[0].node?.manager),
    ['mise'],
  );
});

test('mise active: its bin folder on PATH decides; shims alone leave it unknown', async () => {
  const files = { [miseNode('22.11.0')]: '{"version":"1.0.0"}', [miseNode('20.0.0')]: '{"version":"1.0.0"}' };
  const shims = '/home/a/.local/share/mise/shims';
  const activeBy = async (PATH: string) =>
    (await managedAdapter.scan(context(files, { PATH }))).tools.map(tool => [
      tool.evidence[0].node?.version,
      tool.evidence[0].node?.active,
    ]);
  // `mise activate`: the chosen version's bin folder first, shims behind it.
  assert.deepEqual(await activeBy(posixPath('/home/a/.local/share/mise/installs/node/22.11.0/bin', shims, '/usr/bin')), [
    ['22.11.0', true],
    ['20.0.0', false],
  ]);
  // Shims only: the version comes from mise config, which is not read.
  assert.deepEqual(await activeBy(posixPath(shims, '/usr/bin')), [
    ['22.11.0', undefined],
    ['20.0.0', undefined],
  ]);
  // Neither on PATH.
  assert.deepEqual(await activeBy('/usr/bin'), [
    ['22.11.0', false],
    ['20.0.0', false],
  ]);
});

const asdfNode = (version: string, root = '/home/a/.asdf') =>
  `${root}/installs/nodejs/${version}/lib/node_modules/opencode-ai/package.json`;

test('asdf Node.js globals are reported via npm; ASDF_DATA_DIR replaces ~/.asdf', async () => {
  const files = { [asdfNode('20.11.0')]: '{"version":"1.0.0"}', [asdfNode('22.0.0', '/opt/asdf')]: '{"version":"1.0.0"}' };
  for (const [env, version] of [
    [{}, '20.11.0'],
    [{ ASDF_DATA_DIR: '/opt/asdf' }, '22.0.0'],
  ] as const) {
    const result = await managedAdapter.scan(context(files, env));
    assert.deepEqual(
      result.tools.map(tool => [tool.installSources, tool.evidence[0].node]),
      [[['npm'], { manager: 'asdf', version }]],
    );
  }
});

test('asdf active is unknown behind its shims and false when asdf is not on PATH', async () => {
  const files = { [asdfNode('20.11.0')]: '{"version":"1.0.0"}' };
  const activeBy = async (PATH: string) => (await managedAdapter.scan(context(files, { PATH }))).tools[0].evidence[0].node?.active;
  assert.equal(await activeBy(posixPath('/home/a/.asdf/shims', '/usr/bin')), undefined);
  assert.equal(await activeBy('/usr/bin'), false);
});

const nodenv = (version: string, root = '/home/a/.nodenv') => `${root}/versions/${version}/lib/node_modules/opencode-ai/package.json`;

test('nodenv Node.js globals are reported via npm; NODENV_ROOT replaces ~/.nodenv', async () => {
  const files = { [nodenv('24.1.0')]: '{"version":"1.0.0"}', [nodenv('20.7.0', '/opt/nodenv')]: '{"version":"1.0.0"}' };
  for (const [env, version] of [
    [{}, '24.1.0'],
    [{ NODENV_ROOT: '/opt/nodenv' }, '20.7.0'],
  ] as const) {
    const result = await managedAdapter.scan(context(files, env));
    assert.deepEqual(
      result.tools.map(tool => [tool.installSources, tool.evidence[0].node]),
      [[['npm'], { manager: 'nodenv', version }]],
    );
  }
});

test('nodenv active is unknown behind its shims and false when nodenv is not on PATH', async () => {
  const files = { [nodenv('24.1.0')]: '{"version":"1.0.0"}' };
  const activeBy = async (PATH: string) => (await managedAdapter.scan(context(files, { PATH }))).tools[0].evidence[0].node?.active;
  assert.equal(await activeBy(posixPath('/home/a/.nodenv/shims', '/usr/bin')), undefined);
  assert.equal(await activeBy('/usr/bin'), false);
});

test('Windows npm globals are read from %APPDATA%\\npm, the installer prefix', async () => {
  const prefix = 'C:/Users/a/AppData/Roaming/npm';
  const files = { [`${prefix}/node_modules/opencode-ai/package.json`]: '{"version":"1.0.0"}' };
  const scanWith = (PATH: string, platform: NodeJS.Platform = 'win32') =>
    managedAdapter.scan(context(files, { APPDATA: 'C:/Users/a/AppData/Roaming', PATH }, platform));
  assert.deepEqual(
    (await scanWith(`C:/Windows;${prefix}`)).tools.map(tool => [tool.installSources, tool.evidence[0].node]),
    [[['npm'], { manager: 'system', active: true }]],
  );
  assert.equal((await scanWith('C:/Windows')).tools[0].evidence[0].node?.active, false);
  assert.deepEqual((await scanWith(prefix, 'linux')).tools, []);
});

test('fnm on Windows: %APPDATA%\\fnm, globals in installation\\node_modules, multishell folder on PATH', async () => {
  const roaming = 'C:/Users/a/AppData/Roaming';
  const install = (version: string) => `${roaming}/fnm/node-versions/${version}/installation`;
  const files = {
    [`${install('v20.0.0')}/node_modules/opencode-ai/package.json`]: '{"version":"1.0.0"}',
    [`${install('v22.0.0')}/node_modules/opencode-ai/package.json`]: '{"version":"1.0.0"}',
  };
  const shell = 'C:/Users/a/AppData/Local/fnm_multishells/1_2';
  const result = await managedAdapter.scan(
    context(files, { APPDATA: roaming, PATH: `C:/Windows;${shell}` }, 'win32', { [shell]: install('v22.0.0') }),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.evidence[0].node),
    [
      { manager: 'fnm', version: 'v20.0.0', active: false },
      { manager: 'fnm', version: 'v22.0.0', active: true },
    ],
  );
});

test('nvm-windows v1: %NVM_HOME%\\v<version>, active through the NVM_SYMLINK link on PATH', async () => {
  const home = 'C:/Users/a/AppData/Roaming/nvm';
  const files = {
    [`${home}/v20.11.0/node_modules/opencode-ai/package.json`]: '{"version":"1.0.0"}',
    [`${home}/v22.1.0/node_modules/opencode-ai/package.json`]: '{"version":"1.0.0"}',
    [`${home}/settings.txt`]: 'root: C:/elsewhere',
  };
  const symlink = 'C:/nvm4w/nodejs';
  const result = await managedAdapter.scan(
    context(files, { NVM_HOME: home, NVM_SYMLINK: symlink, PATH: `C:/Windows;${home};${symlink}` }, 'win32', {
      [symlink]: `${home}/v22.1.0`,
    }),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.evidence[0].node),
    [
      { manager: 'nvm-windows', version: 'v20.11.0', active: false },
      { manager: 'nvm-windows', version: 'v22.1.0', active: true },
    ],
  );
});

test('nvm-windows v2: default install root; .shim leaves active unknown, a .nodejs link decides it', async () => {
  const local = 'C:/Users/a/AppData/Local';
  const data = `${local}/Author Software/nvm`;
  const files = { [`${data}/installs/v22.1.0/node_modules/opencode-ai/package.json`]: '{"version":"1.0.0"}' };
  const nodeBy = async (PATH: string, symlinks: Record<string, string> = {}) =>
    (await managedAdapter.scan(context(files, { LOCALAPPDATA: local, PATH }, 'win32', symlinks))).tools.map(tool => tool.evidence[0].node);
  assert.deepEqual(await nodeBy(`${data}/.shim;C:/Windows`), [{ manager: 'nvm-windows', version: 'v22.1.0' }]);
  assert.deepEqual(await nodeBy(`${data}/.nodejs`, { [`${data}/.nodejs`]: `${data}/installs/v22.1.0` }), [
    { manager: 'nvm-windows', version: 'v22.1.0', active: true },
  ]);
  assert.deepEqual(await nodeBy('C:/Windows'), [{ manager: 'nvm-windows', version: 'v22.1.0', active: false }]);
});

test('nvm-windows is not read on other platforms', async () => {
  const files = { '/home/a/nvm/v22.1.0/node_modules/opencode-ai/package.json': '{"version":"1.0.0"}' };
  assert.deepEqual((await managedAdapter.scan(context(files, { NVM_HOME: '/home/a/nvm' }))).tools, []);
});

test('a PATH folder that links to a version bin folder marks that version active', async () => {
  const files = { [nvm('v22.1.0', 'opencode-ai')]: '{"version":"1.0.0"}' };
  const symlinks = { '/home/a/launchers': '/home/a/.nvm/versions/node/v22.1.0/bin' };
  const result = await managedAdapter.scan(context(files, { PATH: posixPath('/usr/bin', '/home/a/launchers') }, 'linux', symlinks));
  assert.equal(result.tools[0].evidence[0].node?.active, true);
});

test('Windows PATH matches install folders regardless of case', async () => {
  const files = { 'C:/Users/A/AppData/Roaming/npm/node_modules/opencode-ai/package.json': '{"version":"1.0.0"}' };
  const result = await managedAdapter.scan(
    context(files, { APPDATA: 'C:/Users/A/AppData/Roaming', PATH: 'c:/users/a/appdata/roaming/npm' }, 'win32'),
  );
  assert.equal(result.tools[0].evidence[0].node?.active, true);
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
  assert.deepEqual([result.tools, result.findings], [[], []]);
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

test('pnpm on Windows: XDG_DATA_HOME, then %LOCALAPPDATA%\\pnpm, else ~/.pnpm', async () => {
  const local = 'C:/Users/a/AppData/Local';
  const ids = async (files: Record<string, string>, env: NodeJS.ProcessEnv) =>
    (await managedAdapter.scan(context(files, env, 'win32'))).tools.map(tool => tool.id);
  assert.deepEqual(await ids(pnpmFiles(`${local}/pnpm/global/5`), { LOCALAPPDATA: local }), ['codex']);
  assert.deepEqual(await ids(pnpmFiles('/xdg/pnpm/global/5'), { LOCALAPPDATA: local, XDG_DATA_HOME: '/xdg' }), ['codex']);
  assert.deepEqual(await ids(pnpmFiles('/home/a/.pnpm/global/5'), {}), ['codex']);
  assert.deepEqual(await ids(pnpmFiles('/home/a/.local/share/pnpm/global/5'), { LOCALAPPDATA: local }), []);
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

const voltaPackage = (root: string, name: string, platform: NodeJS.Platform = 'linux') =>
  `${root}/tools/image/packages/${name}/${platform === 'win32' ? 'node_modules' : 'lib/node_modules'}/${name}/package.json`;
const misePackageDirectory = (name: string) => `npm-${name.replace(/^@/, '').replaceAll('/', '-')}`;
const misePackage = (root: string, name: string, version: string, layout = 'node_modules') =>
  `${root}/${misePackageDirectory(name)}/${version}/${layout}/${name}/package.json`;

test('Volta package image is reported via volta', async () => {
  const result = await managedAdapter.scan(context({ [voltaPackage('/home/a/.volta', 'opencode-ai')]: '{"version":"1.2.3"}' }));
  assert.equal(result.tools.length, 1);
  assert.equal(result.tools[0].id, 'opencode');
  assert.equal(result.tools[0].version, '1.2.3');
  assert.deepEqual(result.tools[0].installSources, ['volta']);
  assert.equal(result.tools[0].installed, true);
  assert.equal(result.tools[0].footprint, false);
});

test('VOLTA_HOME override replaces the Unix default', async () => {
  const result = await managedAdapter.scan(
    context(
      {
        [voltaPackage('/opt/volta', 'opencode-ai')]: '{"version":"2.0.0"}',
        [voltaPackage('/home/a/.volta', '@openai/codex')]: '{"version":"1.0.0"}',
      },
      { VOLTA_HOME: '/opt/volta' },
    ),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
});

test('Volta Windows default uses LOCALAPPDATA', async () => {
  const local = '/Users/winuser/AppData/Local';
  const result = await managedAdapter.scan(
    context({ [voltaPackage(`${local}/Volta`, 'opencode-ai', 'win32')]: '{"version":"1.0.0"}' }, { LOCALAPPDATA: local }, 'win32'),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
});

test('Volta Windows Yarn layout is reported via volta', async () => {
  const root = '/Users/winuser/AppData/Local/Volta';
  const path = `${root}/tools/image/packages/opencode-ai/lib/node_modules/opencode-ai/package.json`;
  const result = await managedAdapter.scan(
    context({ [path]: '{"version":"1.0.0"}' }, { LOCALAPPDATA: '/Users/winuser/AppData/Local' }, 'win32'),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
  assert.deepEqual(result.tools[0].installSources, ['volta']);
});

test('VOLTA_HOME overrides LOCALAPPDATA on Windows', async () => {
  const local = '/Users/winuser/AppData/Local';
  const result = await managedAdapter.scan(
    context(
      {
        [voltaPackage('/opt/volta', 'opencode-ai', 'win32')]: '{"version":"2.0.0"}',
        [voltaPackage(`${local}/Volta`, '@openai/codex', 'win32')]: '{"version":"1.0.0"}',
      },
      { VOLTA_HOME: '/opt/volta', LOCALAPPDATA: local },
      'win32',
    ),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
});

test('Volta ignores non-catalog packages', async () => {
  const result = await managedAdapter.scan(context({ [voltaPackage('/home/a/.volta', 'lodash')]: '{"version":"4.0.0"}' }));
  assert.deepEqual(result.tools, []);
});

test('mise npm package is reported via mise', async () => {
  const root = '/home/a/.local/share/mise/installs';
  const result = await managedAdapter.scan(context({ [misePackage(root, 'opencode-ai', '1.2.3')]: '{"version":"1.2.3"}' }));
  assert.equal(result.tools.length, 1);
  assert.equal(result.tools[0].id, 'opencode');
  assert.equal(result.tools[0].version, '1.2.3');
  assert.deepEqual(result.tools[0].installSources, ['mise']);
});

test('mise scoped package path uses kebab-cased backend name', async () => {
  const path = '/home/a/.local/share/mise/installs/npm-openai-codex/1.0.0/node_modules/@openai/codex/package.json';
  const result = await managedAdapter.scan(context({ [path]: '{"name":"@openai/codex","version":"1.0.0"}' }));
  assert.equal(result.tools.length, 1);
  assert.equal(result.tools[0].id, 'codex');
  assert.deepEqual(result.tools[0].installSources, ['mise']);
});

test('mise npm global-prefix layout is reported', async () => {
  const root = '/home/a/.local/share/mise/installs';
  const result = await managedAdapter.scan(
    context({ [misePackage(root, 'opencode-ai', '1.2.3', 'lib/node_modules')]: '{"version":"1.2.3"}' }),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
});

test('MISE_INSTALLS_DIR override replaces the derived install root', async () => {
  const result = await managedAdapter.scan(
    context(
      {
        [misePackage('/opt/mise-installs', 'opencode-ai', '1.0.0')]: '{"version":"1.0.0"}',
        [misePackage('/home/a/.local/share/mise/installs', '@openai/codex', '1.0.0')]: '{"version":"1.0.0"}',
      },
      { MISE_INSTALLS_DIR: '/opt/mise-installs' },
    ),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
});

test('MISE_DATA_DIR and XDG_DATA_HOME derive the mise install root', async () => {
  const files = {
    [misePackage('/opt/mise-data/installs', 'opencode-ai', '1.0.0')]: '{"version":"1.0.0"}',
    [misePackage('/xdg/mise/installs', '@openai/codex', '1.0.0')]: '{"version":"1.0.0"}',
  };
  assert.deepEqual(
    (await managedAdapter.scan(context(files, { MISE_DATA_DIR: '/opt/mise-data', XDG_DATA_HOME: '/xdg' }))).tools.map(tool => tool.id),
    ['opencode'],
  );
  assert.deepEqual(
    (
      await managedAdapter.scan(
        context({ [misePackage('/xdg/mise/installs', '@openai/codex', '1.0.0')]: '{"version":"1.0.0"}' }, { XDG_DATA_HOME: '/xdg' }),
      )
    ).tools.map(tool => tool.id),
    ['codex'],
  );
});

test('mise Windows default uses LOCALAPPDATA', async () => {
  const local = '/Users/winuser/AppData/Local';
  const result = await managedAdapter.scan(
    context({ [misePackage(`${local}/mise/installs`, 'opencode-ai', '1.0.0')]: '{"version":"1.0.0"}' }, { LOCALAPPDATA: local }, 'win32'),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
});

test('mise Windows default honors XDG_DATA_HOME before LOCALAPPDATA', async () => {
  const xdg = '/Users/winuser/AppData/Roaming';
  const local = '/Users/winuser/AppData/Local';
  const result = await managedAdapter.scan(
    context(
      {
        [misePackage(`${xdg}/mise/installs`, 'opencode-ai', '1.0.0')]: '{"version":"1.0.0"}',
        [misePackage(`${local}/mise/installs`, '@openai/codex', '1.0.0')]: '{"version":"1.0.0"}',
      },
      { XDG_DATA_HOME: xdg, LOCALAPPDATA: local },
      'win32',
    ),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
});

test('MISE_INSTALLS_DIR overrides LOCALAPPDATA on Windows', async () => {
  const local = '/Users/winuser/AppData/Local';
  const result = await managedAdapter.scan(
    context(
      {
        [misePackage('/opt/mise-installs', 'opencode-ai', '2.0.0')]: '{"version":"2.0.0"}',
        [misePackage(`${local}/mise/installs`, '@openai/codex', '1.0.0')]: '{"version":"1.0.0"}',
      },
      { MISE_INSTALLS_DIR: '/opt/mise-installs', LOCALAPPDATA: local },
      'win32',
    ),
  );
  assert.deepEqual(
    result.tools.map(tool => tool.id),
    ['opencode'],
  );
});

test('mise package versions are bounded at MAX_VERSIONS', async () => {
  const files = Object.fromEntries(
    Array.from({ length: 65 }, (_, index) => [
      index === 64
        ? misePackage('/home/a/.local/share/mise/installs', 'opencode-ai', `v${String(index).padStart(2, '0')}`)
        : `/home/a/.local/share/mise/installs/npm-opencode-ai/v${String(index).padStart(2, '0')}/node_modules/unrelated/package.json`,
      '{"version":"1.0.0"}',
    ]),
  );
  assert.deepEqual((await managedAdapter.scan(context(files))).tools, []);
});

test('mise ignores non-catalog packages', async () => {
  const result = await managedAdapter.scan(
    context({ '/home/a/.local/share/mise/installs/npm-lodash/4.0.0/node_modules/lodash/package.json': '{"version":"4.0.0"}' }),
  );
  assert.deepEqual(result.tools, []);
});

test('Volta and mise evidence merge into one tool', async () => {
  const files = {
    [voltaPackage('/home/a/.volta', 'opencode-ai')]: '{"version":"1.2.3"}',
    [misePackage('/home/a/.local/share/mise/installs', 'opencode-ai', '1.2.3')]: '{"version":"1.2.3"}',
  };
  const matching = await scan(context(files), [managedAdapter]);
  assert.equal(matching.tools.length, 1);
  assert.deepEqual(matching.tools[0].installSources.sort(), ['mise', 'volta']);
  assert.equal(matching.tools[0].version, '1.2.3');

  const conflicting = await scan(
    context({
      [voltaPackage('/home/a/.volta', 'opencode-ai')]: '{"version":"1.2.3"}',
      [misePackage('/home/a/.local/share/mise/installs', 'opencode-ai', '1.2.4')]: '{"version":"1.2.4"}',
    }),
    [managedAdapter],
  );
  assert.equal(conflicting.tools[0].version, undefined);
});

test('malformed and unreadable Volta or mise manifests are handled', async () => {
  const voltaPath = voltaPackage('/home/a/.volta', 'opencode-ai');
  const malformed = await managedAdapter.scan(context({ [voltaPath]: '{' }));
  assert.deepEqual(malformed.tools, []);
  assert.deepEqual(
    malformed.findings.map(finding => finding.code),
    ['malformed-package-metadata'],
  );

  const misePath = misePackage('/home/a/.local/share/mise/installs', 'opencode-ai', '1.0.0');
  const base = context({ [misePath]: '{}' });
  const unreadableContext: ScanContext = {
    ...base,
    fs: {
      ...base.fs,
      async readText(path) {
        return normalizePath(path) === normalizePath(misePath) ? { error: 'unreadable' as const } : base.fs.readText(path);
      },
    },
  };
  assert.deepEqual(
    await unreadableContext.fs.readText(
      win32.join('/home/a/.local/share/mise/installs/npm-opencode-ai/1.0.0/node_modules/opencode-ai/package.json'),
    ),
    {
      error: 'unreadable',
    },
  );
  const unreadableResult = await managedAdapter.scan(unreadableContext);
  assert.deepEqual(unreadableResult.tools, []);
  assert.deepEqual(
    unreadableResult.findings.map(finding => finding.code),
    ['package-source-unreadable'],
  );
});

test('Volta and mise reject non-object and mismatched package manifests', async () => {
  const manifests = ['null', '[]', '{"name":"lodash"}'];
  const sources = [
    (manifest: string) => context({ [voltaPackage('/home/a/.volta', 'opencode-ai')]: manifest }),
    (manifest: string) => context({ [misePackage('/home/a/.local/share/mise/installs', 'opencode-ai', '1.0.0')]: manifest }),
  ];
  for (const source of sources) {
    for (const manifest of manifests) {
      const result = await managedAdapter.scan(source(manifest));
      assert.deepEqual(result.tools, []);
      assert.deepEqual(
        result.findings.map(finding => finding.code),
        ['malformed-package-metadata'],
      );
    }
  }
});

test('Volta and mise skip symlinked roots and package versions', async () => {
  const temp = await makeTempDir('inventory-managed-links-');
  try {
    const voltaTarget = join(temp, 'volta-target');
    const voltaLink = join(temp, 'volta-link');
    const voltaManifest = join(voltaTarget, 'tools/image/packages/opencode-ai/lib/node_modules/opencode-ai/package.json');
    await mkdir(join(voltaTarget, 'tools/image/packages/opencode-ai/lib/node_modules/opencode-ai'), { recursive: true });
    await writeFile(voltaManifest, '{"version":"1.0.0"}');
    await symlink(voltaTarget, voltaLink);

    const installs = join(temp, 'mise-installs');
    const miseTarget = join(temp, 'mise-target');
    const misePackageRoot = join(installs, 'npm-opencode-ai');
    await mkdir(join(miseTarget, 'node_modules/opencode-ai'), { recursive: true });
    await writeFile(join(miseTarget, 'node_modules/opencode-ai/package.json'), '{"version":"1.0.0"}');
    await mkdir(misePackageRoot, { recursive: true });
    await symlink(miseTarget, join(misePackageRoot, 'v1.0.0'));

    const base = context({}, { VOLTA_HOME: voltaLink, MISE_INSTALLS_DIR: installs });
    const result = await managedAdapter.scan({ ...base, fs: createReadonlyFs() });
    assert.deepEqual(result.tools, []);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

// pnpm is on PATH but outside the trusted directories, so only the disk scan can cover its globals.
async function untrustedPnpmFindings(files: Record<string, string>, unreadable?: string): Promise<string[]> {
  const ctx = context(files);
  const { list } = ctx.fs;
  ctx.fs.findOnPath = async name => [`/home/a/.local/share/pnpm/bin/${name}`];
  ctx.fs.list = async path => (normalizePath(path) === unreadable ? { error: 'unreadable' } : list(path));
  ctx.probe = { run: async () => ({ stdout: '', error: 'not-found' }) };
  return (await scan(ctx, [managedAdapter, pnpmAdapter])).findings.map(finding => finding.message);
}

const pnpmGlobal = '/home/a/.local/share/pnpm/global';
const pnpmNotProbed = 'pnpm not probed (not in trusted dirs; its global packages could not be read from disk)';
const unrelated = JSON.stringify({ dependencies: { pnpm: '1.0.0' } });

test('an untrusted pnpm gives no finding when its global folder was read, even without known tools', async () => {
  assert.deepEqual(await untrustedPnpmFindings({ [`${pnpmGlobal}/5/package.json`]: unrelated }), []);
  const nested = { [`${pnpmGlobal}/v11/1-a/package.json`]: unrelated, [`${pnpmGlobal}/v11/pnpm-lock.yaml`]: '' };
  assert.deepEqual(await untrustedPnpmFindings(nested), []);
});

test('npm on Windows gives no finding when its global folder was read', async () => {
  const roaming = 'C:/Users/a/AppData/Roaming';
  const messages = async (files: Record<string, string>) => {
    const ctx = context(files, { APPDATA: roaming, PATH: `${roaming}/npm` }, 'win32');
    ctx.fs.findOnPath = async name => [`${roaming}/npm/${name}.cmd`];
    ctx.probe = { run: async () => ({ stdout: '', error: 'not-found' }) };
    return (await scan(ctx, [managedAdapter, npmAdapter])).findings.map(finding => finding.message);
  };
  const skipped = 'npm not probed (no manager is run on Windows; nvm/fnm/pnpm roots are scanned from disk)';
  assert.deepEqual(await messages({ [`${roaming}/npm/node_modules/unrelated/package.json`]: '{}' }), []);
  assert.deepEqual(await messages({}), [skipped]);
  const broken = await messages({ [`${roaming}/npm/node_modules/opencode-ai/package.json`]: '{' });
  assert.ok(broken.includes(skipped));
});

test('an untrusted pnpm is still reported when its global folder is missing or has an unknown layout', async () => {
  assert.deepEqual(await untrustedPnpmFindings({}), [pnpmNotProbed]);
  assert.deepEqual(await untrustedPnpmFindings({ [`${pnpmGlobal}/v99/a/b/package.json`]: unrelated }), [pnpmNotProbed]);
});

test('an untrusted pnpm is still reported when part of its global folder is unreadable or malformed', async () => {
  const files = { [`${pnpmGlobal}/5/package.json`]: unrelated, [`${pnpmGlobal}/v11/1-a/package.json`]: unrelated };
  assert.ok((await untrustedPnpmFindings(files, `${pnpmGlobal}/v11`)).includes(pnpmNotProbed));
  const unreadableRoot = await untrustedPnpmFindings(files, pnpmGlobal);
  assert.deepEqual(unreadableRoot.sort(), ['managed Node.js package directories could not be read', pnpmNotProbed]);
  assert.ok((await untrustedPnpmFindings({ ...files, [`${pnpmGlobal}/v11/1-a/package.json`]: '{' })).includes(pnpmNotProbed));
});

test('a pnpm install in an unknown layout beside a readable one keeps the finding', async () => {
  const files = { [`${pnpmGlobal}/5/package.json`]: unrelated, [`${pnpmGlobal}/v99/a/b/package.json`]: unrelated };
  assert.deepEqual(await untrustedPnpmFindings(files), [pnpmNotProbed]);
});

test('a pnpm package.json that is not an object is malformed, not read', async () => {
  for (const root of ['null', '[]']) {
    const messages = await untrustedPnpmFindings({ [`${pnpmGlobal}/5/package.json`]: root });
    assert.ok(messages.includes(pnpmNotProbed), root);
    assert.ok(messages.includes('managed Node.js package metadata was invalid'), root);
  }
  assert.deepEqual(await untrustedPnpmFindings({ [`${pnpmGlobal}/5/package.json`]: '{}' }), []);
});

test('stray files in the pnpm global folder are ignored', async () => {
  const files = { [`${pnpmGlobal}/5/package.json`]: unrelated, [`${pnpmGlobal}/notes.txt`]: '' };
  const strict = context(files).fs;
  const ctx = {
    ...context(files),
    fs: {
      ...strict,
      // The real filesystem reports listing a file as an error.
      list: async (path: string) => ((await strict.stat(path)).value === 'file' ? { error: 'unreadable' as const } : strict.list(path)),
    },
  };
  const result = await managedAdapter.scan(ctx);
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.covered, ['pnpm']);
});

const runningOn = async (ctx: ScanContext, path: string) =>
  (await scan({ ...ctx, node: { version: 'v26.0.0', path } }, [managedAdapter])).node?.current?.manager;

test('the manager of the Node.js running the scan is read from its path', async () => {
  for (const [path, manager] of [
    ['/home/a/.nvm/versions/node/v26.0.0/bin/node', 'nvm'],
    ['/run/user/1/fnm_multishells/1_2/bin/node', 'fnm'],
    ['/home/a/.volta/tools/image/node/26.0.0/bin/node', 'volta'],
    ['/home/a/.vite-plus/js_runtime/node/26.0.0/bin/node', 'vite-plus'],
    ['/home/a/.local/share/mise/installs/node/26.0.0/bin/node', 'mise'],
    ['/home/a/.asdf/installs/nodejs/26.0.0/bin/node', 'asdf'],
    ['/home/a/.nodenv/versions/26.0.0/bin/node', 'nodenv'],
    ['/home/a/.proto/tools/node/26.0.0/bin/node', 'proto'],
    ['/home/a/.local/share/pnpm/nodejs/26.0.0/bin/node', 'pnpm'],
    ['/opt/homebrew/Cellar/node/26.0.0/bin/node', 'homebrew'],
    ['/nix/store/abc-nodejs-26.0.0/bin/node', 'nix'],
    ['/snap/node/1/bin/node', 'snap'],
    ['/usr/bin/node', 'system'],
  ])
    assert.equal(await runningOn(context({}), path), manager, path);
  for (const [path, manager] of [
    ['C:\\Users\\a\\scoop\\apps\\nodejs\\current\\node.exe', 'scoop'],
    ['C:\\Users\\a\\AppData\\Local\\Microsoft\\WinGet\\Packages\\OpenJS.NodeJS\\node.exe', 'winget'],
    ['C:\\Program Files\\nodejs\\node.exe', 'system'],
  ])
    assert.equal(await runningOn(context({}, {}, 'win32'), path), manager, path);
});

test('NVM_SYMLINK counts only while it is a link, not when nvm-windows left the variable behind', async () => {
  const env = { NVM_SYMLINK: 'C:/Program Files/nodejs' };
  const path = 'c:\\program files\\nodejs\\node.exe';
  assert.equal(await runningOn(context({}, env, 'win32'), path), 'system');
  assert.equal(await runningOn(context({}, env, 'win32', { [env.NVM_SYMLINK]: 'C:/nvm/v26.0.0' }), path), 'nvm-windows');
});

test('the report lists every Node.js a version manager keeps, with the tools npm put in it', async () => {
  const fnm = '/home/a/.fnm/node-versions';
  const files = {
    [`${fnm}/v22.0.0/installation/lib/node_modules/@openai/codex/package.json`]: '{"version":"0.42.0"}',
    [`${fnm}/v24.0.0/installation/bin/node`]: '',
    [`${fnm}/.downloads/partial`]: '',
  };
  const { node } = await scan(context(files, { PATH: '/usr/bin' }), [managedAdapter]);
  assert.equal(node?.current, undefined);
  assert.deepEqual(
    node?.installs.map(({ path, managerFound, ...install }) => ({ ...install, path: normalizePath(path) })),
    [
      {
        manager: 'fnm',
        version: 'v22.0.0',
        active: false,
        path: `${fnm}/v22.0.0/installation`,
        tools: [{ id: 'codex', version: '0.42.0' }],
      },
      { manager: 'fnm', version: 'v24.0.0', active: false, path: `${fnm}/v24.0.0/installation` },
    ],
  );
  assert.equal((await scan(context({}), [managedAdapter])).node, undefined);
});

test('Vite+ Node.js versions are found in its old and new folders, and VP_HOME replaces both', async () => {
  const old = '/home/a/.vite-plus/js_runtime/node/22.0.0';
  const data = '/home/a/.local/share/vite-plus/js_runtime/node/24.0.0';
  const custom = '/opt/vp/js_runtime/node/26.0.0';
  const files = {
    [`${old}/bin/node`]: '',
    [`${data}/lib/node_modules/opencode-ai/package.json`]: '{"version":"1.0.0"}',
    [`${custom}/bin/node`]: '',
  };
  const found = async (env: NodeJS.ProcessEnv) =>
    (await managedAdapter.scan(context(files, env))).nodes?.map(node => [node.manager, normalizePath(node.path), node.active]);
  // Its shims pick the version, so with them on PATH it is not known which one is in use.
  assert.deepEqual(await found({ PATH: '/home/a/.local/share/vite-plus/bin' }), [
    ['vite-plus', old, false],
    ['vite-plus', data, undefined],
  ]);
  assert.deepEqual(await found({ VP_HOME: '/opt/vp', PATH: '/usr/bin' }), [['vite-plus', custom, false]]);
  const local = 'C:/Users/a/AppData/Local';
  const windows = `${local}/vite-plus/data/js_runtime/node/24.0.0`;
  const onWindows = await managedAdapter.scan(context({ [`${windows}/node.exe`]: '' }, { LOCALAPPDATA: local }, 'win32'));
  assert.deepEqual(
    onWindows.nodes?.map(node => [node.manager, normalizePath(node.path)]),
    [['vite-plus', windows]],
  );
});

test('a Vite+ data folder named twice is scanned once', async () => {
  const data = '/home/a/.local/share/vite-plus';
  const files = { [`${data}/js_runtime/node/24.0.0/lib/node_modules/opencode-ai/package.json`]: '{"version":"1.0.0"}' };
  const found = async (env: NodeJS.ProcessEnv) => (await managedAdapter.scan(context(files, env))).nodes?.length;
  assert.equal(await found({ PATH: '/usr/bin' }), 1);
  assert.equal(await found({ PATH: '/usr/bin', VP_DATA_DIR: data }), 1);
  // Windows: separators differ between the variable and the default.
  const local = 'C:/Users/a/AppData/Local';
  const windows = { [`${local}/vite-plus/data/js_runtime/node/24.0.0/node.exe`]: '' };
  const onWindows = async (env: NodeJS.ProcessEnv) => (await managedAdapter.scan(context(windows, env, 'win32'))).nodes?.length;
  assert.equal(await onWindows({ LOCALAPPDATA: local }), 1);
  assert.equal(await onWindows({ LOCALAPPDATA: local, VP_DATA_DIR: 'C:\\Users\\a\\AppData\\Local\\vite-plus\\data' }), 1);
});

test('with two installs of one version, the one the running node sits in is current', () => {
  const a = { manager: 'nvm', version: 'v24.0.0', path: '/home/a/.nvm/versions/node/v24.0.0' } as const;
  const b = { manager: 'nvm', version: 'v24.0.0', path: '/home/a/.config/nvm/versions/node/v24.0.0' } as const;
  const current = { manager: 'nvm', version: 'v24.0.0', path: `${b.path}/bin/node` } as const;
  const node = { current, installs: [a, b] };
  assert.deepEqual(
    [a, b].map(install => isCurrent(install, node)),
    [false, true],
  );
  // A running node outside every install (a link) is matched by manager and version.
  const linked = { ...node, current: { ...current, path: '/run/link/node' } };
  assert.deepEqual(
    [a, b].map(install => isCurrent(install, linked)),
    [true, true],
  );
});

test('each version manager is looked for on PATH, in its own folders and where installers put it', async () => {
  const fnm = { '/home/a/.fnm/node-versions/v22.0.0/installation/bin/node': '' };
  const nvm = { '/home/a/.nvm/versions/node/v22.0.0/bin/node': '' };
  const managerFound = async (files: Record<string, string>, programs: string[] = [], env: NodeJS.ProcessEnv = { PATH: '/usr/bin' }) => {
    const ctx = context(files, env);
    ctx.fs.findOnPath = async (name, search) => programs.filter(program => normalizePath(join(search.env.PATH ?? '', name)) === program);
    return (await managedAdapter.scan(ctx)).nodes?.map(node => node.managerFound);
  };
  assert.deepEqual(await managerFound(fnm), [false]);
  for (const place of ['/usr/bin/fnm', '/home/a/.fnm/fnm', '/home/a/.cargo/bin/fnm', '/opt/homebrew/bin/fnm'])
    assert.deepEqual(await managerFound(fnm, [place]), [true], place);
  // Another tool's program does not count, and without a PATH the answer is not known.
  assert.deepEqual(await managerFound(fnm, ['/usr/bin/nvm']), [false]);
  assert.deepEqual(await managerFound(fnm, [], {}), [undefined]);
  // nvm is a shell script, not a program.
  assert.deepEqual(await managerFound(nvm), [false]);
  assert.deepEqual(await managerFound({ ...nvm, '/home/a/.nvm/nvm.sh': '' }), [true]);
  assert.deepEqual(await managerFound({ ...nvm, '/opt/homebrew/Cellar/nvm/0.40.0/nvm.sh': '' }), [true]);
});

test('MISE_INSTALL_PATH is followed, and a missing nvm-windows is reported only for version 1', async () => {
  const mise = context(
    { '/home/a/.local/share/mise/installs/node/22.0.0/bin/node': '' },
    { PATH: '/usr/bin', MISE_INSTALL_PATH: '/opt/x/mise' },
  );
  mise.fs.findOnPath = async (name, search) => (normalizePath(join(search.env.PATH ?? '', name)) === '/opt/x/mise' ? ['/opt/x/mise'] : []);
  assert.deepEqual(
    (await managedAdapter.scan(mise)).nodes?.map(node => node.managerFound),
    [true],
  );
  const local = 'C:/Users/a/AppData/Local';
  const windows = async (install: string, env: NodeJS.ProcessEnv) => {
    const ctx = context({ [`${install}/node.exe`]: '' }, { PATH: 'C:/Windows', LOCALAPPDATA: local, ...env }, 'win32');
    return (await managedAdapter.scan(ctx)).nodes?.map(node => node.managerFound);
  };
  assert.deepEqual(await windows('C:/nvm/v22.0.0', { NVM_HOME: 'C:/nvm' }), [false]);
  assert.deepEqual(await windows(`${local}/Author Software/nvm/installs/v22.0.0`, {}), [undefined]);
});

test('Node.js versions whose manager is gone are one finding, unless one of them is in use', async () => {
  const versions = '/home/a/.fnm/node-versions';
  const files = { [`${versions}/v22.0.0/installation/bin/node`]: '', [`${versions}/v24.0.0/installation/bin/node`]: '' };
  const leftovers = async (PATH: string, node?: ScanContext['node']) =>
    (await scan({ ...context(files, { PATH }), node }, [managedAdapter])).findings.map(f => [
      f.code,
      f.message,
      normalizePath(f.path ?? ''),
    ]);
  assert.deepEqual(await leftovers('/usr/bin'), [
    ['leftover-node-versions', 'fnm was not found, but Node.js versions it installed are still on disk (v22.0.0, v24.0.0)', versions],
  ]);
  assert.deepEqual(await leftovers(`${versions}/v24.0.0/installation/bin`), []);
  assert.deepEqual(await leftovers('/usr/bin', { version: 'v24.0.0', path: '/run/fnm_multishells/1/bin/node' }), []);
});
