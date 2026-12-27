import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { lspAdapter } from '../src/adapters/lsp.js';
import { enabledClaudePlugins } from '../src/adapters/lsp-claude.js';
import { opencodeAdapter } from '../src/adapters/opencode.js';
import { createReadonlyFs } from '../src/fs.js';
import type { ScanContext, Tool } from '../src/model.js';
import { scan } from '../src/scan.js';
import { makeTempDir } from './helpers.js';

async function fixture(run: (ctx: ScanContext) => Promise<void>) {
  const root = await makeTempDir('inventory-lsp-');
  const home = join(root, 'home'),
    cwd = join(root, 'work');
  await mkdir(home);
  await mkdir(cwd);
  try {
    await run({
      home,
      cwd,
      platform: 'linux',
      env: { PATH: '' },
      fs: createReadonlyFs(),
      probe: {
        async run() {
          return { stdout: '', error: 'unavailable' };
        },
      },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function put(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, typeof value === 'string' ? value : JSON.stringify(value));
}

const lsp = (tool: Tool | undefined) => (tool?.components ?? []).filter(c => c.kind === 'lsp').map(c => [c.name, c.source.scope]);

const find = (tools: Tool[], id: string) => tools.find(tool => tool.id === id);

test('lsp adapter reads OpenCode user and project lsp maps', async () =>
  fixture(async ctx => {
    await put(join(ctx.home, '.config', 'opencode', 'opencode.json'), {
      lsp: { gopls: { command: ['gopls'] }, eslint: { disabled: true }, bad: 'x' },
    });
    await put(join(ctx.cwd, '.opencode', 'opencode.json'), {
      lsp: { pyright: { command: ['pyright-langserver', '--stdio'], env: { TOKEN: 'sk-secret' } } },
    });
    const result = await lspAdapter.scan(ctx);
    const tool = find(result.tools, 'opencode');
    assert.deepEqual(lsp(tool), [
      ['gopls', 'user'],
      ['pyright', 'project'],
    ]);
    assert.deepEqual(tool?.capabilities, ['lsp-servers']);
    assert.deepEqual(tool?.evidence, []);
    assert.equal(tool?.footprint, false);
    const text = JSON.stringify(result);
    assert.ok(!text.includes('sk-secret'));
    assert.ok(!text.includes('pyright-langserver'));
  }));

test('lsp adapter reads the same OpenCode files as the OpenCode adapter', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.cwd, '.git'));
    const cwd = join(ctx.cwd, 'pkg');
    await mkdir(cwd);
    await put(join(ctx.cwd, 'opencode.json'), { lsp: { root: {} } });
    await put(join(ctx.home, 'xdg', 'opencode', 'opencode.json'), { lsp: { moved: {} } });
    const { tools } = await lspAdapter.scan({ ...ctx, cwd, env: { PATH: '', XDG_CONFIG_HOME: join(ctx.home, 'xdg') } });
    assert.deepEqual(lsp(find(tools, 'opencode')), [
      ['moved', 'user'],
      ['root', 'project'],
    ]);
  }));

test('an OpenCode server turned off in a closer file is not listed, and one turned on again is', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.cwd, '.git'));
    const cwd = join(ctx.cwd, 'pkg');
    await put(join(ctx.home, '.config', 'opencode', 'opencode.json'), { lsp: { a: {}, b: {}, back: { disabled: true } } });
    await put(join(ctx.cwd, 'opencode.json'), { lsp: { a: {}, c: {}, back: {} } });
    await put(join(cwd, 'opencode.json'), { lsp: { a: { disabled: true }, back: { disabled: false } } });
    const { tools } = await lspAdapter.scan({ ...ctx, cwd });
    assert.deepEqual(lsp(find(tools, 'opencode')), [
      ['b', 'user'],
      ['c', 'project'],
      ['back', 'project'],
    ]);
  }));

test('a Crush server turned off in the project stays listed for the user', async () =>
  fixture(async ctx => {
    await put(join(ctx.home, '.config', 'crush', 'crush.json'), { lsp: { go: {} } });
    await put(join(ctx.cwd, 'crush.json'), { lsp: { go: { disabled: true } } });
    assert.deepEqual(lsp(find((await lspAdapter.scan(ctx)).tools, 'crush')), [['go', 'user']]);
  }));

test('lsp adapter reads Claude plugins enabled in the settings.local.json at the repository root', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.cwd, '.git'));
    const cwd = join(ctx.cwd, 'pkg');
    await mkdir(cwd);
    const plugins = join(ctx.home, '.claude', 'plugins');
    const installPath = join(plugins, 'cache', 'market', 'go', '1.0.0');
    await put(join(installPath, '.lsp.json'), { gopls: {} });
    await put(join(plugins, 'installed_plugins.json'), { plugins: { 'go@market': [{ scope: 'user', installPath }] } });
    await put(join(ctx.cwd, '.claude', 'settings.local.json'), { enabledPlugins: { 'go@market': true } });
    const { tools } = await lspAdapter.scan({ ...ctx, cwd });
    assert.deepEqual(lsp(find(tools, 'claude-code')), [['gopls', 'project']]);
  }));

test('lsp adapter ignores boolean opencode lsp', async () =>
  fixture(async ctx => {
    await put(join(ctx.home, '.config', 'opencode', 'opencode.json'), { lsp: true });
    const result = await lspAdapter.scan(ctx);
    assert.equal(find(result.tools, 'opencode'), undefined);
  }));

test('lsp adapter reads Crush, Copilot and Kiro keys', async () =>
  fixture(async ctx => {
    const xdg = join(ctx.home, 'xdg');
    ctx.env.XDG_CONFIG_HOME = xdg;
    await put(join(xdg, 'crush', 'crush.json'), { lsp: { gopls: {} } });
    await put(join(ctx.home, '.copilot', 'lsp-config.json'), { lspServers: { ts: {} } });
    await put(join(ctx.cwd, '.github', 'lsp.json'), { lspServers: { rust: {} } });
    await put(join(ctx.cwd, '.kiro', 'settings', 'lsp.json'), { languages: { typescript: {} } });
    const { tools } = await lspAdapter.scan(ctx);
    assert.deepEqual(lsp(find(tools, 'crush')), [['gopls', 'user']]);
    assert.deepEqual(lsp(find(tools, 'copilot-cli')), [
      ['ts', 'user'],
      ['rust', 'project'],
    ]);
    assert.deepEqual(lsp(find(tools, 'kiro')), [['typescript', 'project']]);
    assert.deepEqual(
      find(tools, 'copilot-cli')?.evidence.map(e => e.path),
      [join(ctx.cwd, '.github', 'lsp.json')],
    );
    assert.equal(find(tools, 'copilot-cli')?.evidence[0].detector, 'lsp');
    assert.equal(find(tools, 'copilot-cli')?.name, 'GitHub Copilot CLI');
  }));

test('malformed shared file gives one finding with --lsp', async () =>
  fixture(async ctx => {
    const shared = join(ctx.home, '.config', 'opencode', 'opencode.json');
    const kiro = join(ctx.cwd, '.kiro', 'settings', 'lsp.json');
    await put(shared, '{');
    await put(kiro, '{');
    const report = await scan(ctx, [opencodeAdapter, lspAdapter]);
    assert.deepEqual(
      report.findings
        .filter(f => f.code === 'malformed-config')
        .map(f => f.path)
        .sort(),
      [shared, kiro].sort(),
    );
  }));

test('enabledClaudePlugins applies settings precedence', () => {
  const resolved = enabledClaudePlugins([
    { scope: 'user', object: { enabledPlugins: { 'a@m': true, 'b@m': true } } },
    { scope: 'project', object: { enabledPlugins: { 'b@m': false, 'c@m': true } } },
    { scope: 'project', object: {} },
  ]);
  assert.deepEqual([...resolved.entries()].sort(), [
    ['a@m', 'user'],
    ['c@m', 'project'],
  ]);
});

async function claudePlugin(ctx: ScanContext, record: Record<string, unknown>, files: Record<string, unknown>) {
  await put(join(ctx.home, '.claude', 'plugins', 'installed_plugins.json'), {
    version: 2,
    plugins: { 'pyright-lsp@official': [record] },
  });
  for (const [path, value] of Object.entries(files)) await put(path, value);
}

const cacheDir = (ctx: ScanContext, ...parts: string[]) => join(ctx.home, '.claude', 'plugins', 'cache', ...parts);

test('Claude plugin LSP servers come from the active install', async () =>
  fixture(async ctx => {
    const install = cacheDir(ctx, 'official', 'pyright-lsp', '1.0.0');
    await claudePlugin(
      ctx,
      { scope: 'user', installPath: install, version: '1.0.0' },
      {
        [join(install, '.claude-plugin', 'plugin.json')]: {
          name: 'pyright-lsp',
          lspServers: { pyright: { command: 'pyright-langserver' } },
        },
        [join(install, '.lsp.json')]: { basedpyright: { command: 'x' } },
        [cacheDir(ctx, 'official', 'pyright-lsp', '0.9.0', '.lsp.json')]: { old: {} },
        [join(ctx.home, '.claude', 'settings.json')]: { enabledPlugins: { 'pyright-lsp@official': true } },
      },
    );
    const { tools } = await lspAdapter.scan(ctx);
    const tool = find(tools, 'claude-code');
    assert.deepEqual(lsp(tool).sort(), [
      ['basedpyright', 'user'],
      ['pyright', 'user'],
    ]);
    assert.equal(tool?.name, 'Claude Code');
    assert.ok(!JSON.stringify(tools).includes('pyright-langserver'));
  }));

test('Claude plugin lspServers array form is merged', async () =>
  fixture(async ctx => {
    const install = cacheDir(ctx, 'official', 'pyright-lsp', '1.0.0');
    await claudePlugin(
      ctx,
      { scope: 'user', installPath: install },
      {
        [join(install, '.claude-plugin', 'plugin.json')]: { lspServers: ['./lsp.json', { a: {} }, { b: {} }] },
        [join(ctx.home, '.claude', 'settings.json')]: { enabledPlugins: { 'pyright-lsp@official': true } },
      },
    );
    assert.deepEqual(lsp(find((await lspAdapter.scan(ctx)).tools, 'claude-code')).sort(), [
      ['a', 'user'],
      ['b', 'user'],
    ]);
  }));

test('Claude plugin disabled in project settings yields nothing', async () =>
  fixture(async ctx => {
    const install = cacheDir(ctx, 'official', 'pyright-lsp', '1.0.0');
    await claudePlugin(
      ctx,
      { scope: 'user', installPath: install },
      {
        [join(install, '.lsp.json')]: { pyright: {} },
        [join(ctx.home, '.claude', 'settings.json')]: { enabledPlugins: { 'pyright-lsp@official': true } },
        [join(ctx.cwd, '.claude', 'settings.json')]: { enabledPlugins: { 'pyright-lsp@official': false } },
      },
    );
    assert.deepEqual(lsp(find((await lspAdapter.scan(ctx)).tools, 'claude-code')), []);
  }));

test('Claude plugin enabled only in project settings is project scope', async () =>
  fixture(async ctx => {
    const install = cacheDir(ctx, 'official', 'pyright-lsp', '1.0.0');
    await claudePlugin(
      ctx,
      { scope: 'user', installPath: install },
      {
        [join(install, '.lsp.json')]: { pyright: {} },
        [join(ctx.cwd, '.claude', 'settings.local.json')]: { enabledPlugins: { 'pyright-lsp@official': true } },
      },
    );
    assert.deepEqual(lsp(find((await lspAdapter.scan(ctx)).tools, 'claude-code')), [['pyright', 'project']]);
  }));

test('Claude plugin installPath outside the cache is ignored', async () =>
  fixture(async ctx => {
    const evil = join(ctx.home, 'evil');
    await claudePlugin(
      ctx,
      { scope: 'user', installPath: `${cacheDir(ctx)}/../../../evil` },
      {
        [join(evil, '.lsp.json')]: { pyright: {} },
        [join(ctx.home, '.claude', 'settings.json')]: { enabledPlugins: { 'pyright-lsp@official': true } },
      },
    );
    assert.deepEqual(lsp(find((await lspAdapter.scan(ctx)).tools, 'claude-code')), []);
  }));

test('Claude project-scoped install for another project is ignored', async () =>
  fixture(async ctx => {
    const install = cacheDir(ctx, 'official', 'pyright-lsp', '1.0.0');
    await claudePlugin(
      ctx,
      { scope: 'project', projectPath: '/other', installPath: install },
      {
        [join(install, '.lsp.json')]: { pyright: {} },
        [join(ctx.home, '.claude', 'settings.json')]: { enabledPlugins: { 'pyright-lsp@official': true } },
      },
    );
    assert.deepEqual(lsp(find((await lspAdapter.scan(ctx)).tools, 'claude-code')), []);
  }));

test('malformed installed_plugins.json gives one malformed-config finding', async () =>
  fixture(async ctx => {
    const index = join(ctx.home, '.claude', 'plugins', 'installed_plugins.json');
    await put(index, '{');
    await put(join(ctx.home, '.claude', 'settings.json'), { enabledPlugins: { 'x@m': true } });
    const { findings } = await lspAdapter.scan(ctx);
    assert.deepEqual(
      findings.map(f => [f.code, f.path, f.toolId]), // adapter findings: one tool each, merged later by scan()
      [['malformed-config', index, 'claude-code']],
    );
  }));

test('Claude plugin manifest is evidence only when it declares servers', async () =>
  fixture(async ctx => {
    const lspPlugin = cacheDir(ctx, 'official', 'pyright-lsp', '1.0.0');
    const other = cacheDir(ctx, 'official', 'other', '1.0.0');
    await put(join(ctx.home, '.claude', 'plugins', 'installed_plugins.json'), {
      version: 2,
      plugins: {
        'pyright-lsp@official': [{ scope: 'user', installPath: lspPlugin }],
        'other@official': [{ scope: 'local', projectPath: ctx.cwd, installPath: other }],
      },
    });
    await put(join(lspPlugin, '.claude-plugin', 'plugin.json'), { lspServers: { pyright: {} } });
    await put(join(other, '.claude-plugin', 'plugin.json'), { name: 'other' });
    await put(join(other, '.lsp.json'), { gopls: {} });
    await put(join(ctx.home, '.claude', 'settings.json'), {
      enabledPlugins: { 'pyright-lsp@official': true, 'other@official': true },
    });
    const tool = find((await lspAdapter.scan(ctx)).tools, 'claude-code');
    assert.deepEqual(lsp(tool).sort(), [
      ['gopls', 'user'],
      ['pyright', 'user'],
    ]);
    assert.deepEqual(
      tool?.evidence.map(e => e.path).sort(),
      [
        join(ctx.home, '.claude', 'plugins', 'installed_plugins.json'),
        join(lspPlugin, '.claude-plugin', 'plugin.json'),
        join(other, '.lsp.json'),
      ].sort(),
    );
  }));

test('missing installed_plugins.json gives no findings or components', async () =>
  fixture(async ctx => {
    await put(join(ctx.home, '.claude', 'settings.json'), { enabledPlugins: { 'x@m': true } });
    const result = await lspAdapter.scan(ctx);
    assert.deepEqual(result, { tools: [], findings: [] });
  }));

test('malformed or empty Claude LSP files give one finding each', async () =>
  fixture(async ctx => {
    const install = cacheDir(ctx, 'official', 'pyright-lsp', '1.0.0');
    await claudePlugin(
      ctx,
      { scope: 'user', installPath: install },
      {
        [join(install, '.lsp.json')]: '{',
        [join(install, '.claude-plugin', 'plugin.json')]: '{',
        [join(ctx.home, '.claude', 'settings.json')]: { enabledPlugins: { 'pyright-lsp@official': true } },
      },
    );
    const { findings } = await lspAdapter.scan(ctx);
    assert.deepEqual(findings.map(f => [f.code, f.path]).sort(), [
      ['malformed-config', join(install, '.claude-plugin', 'plugin.json')],
      ['malformed-config', join(install, '.lsp.json')],
    ]);
    await put(join(ctx.home, '.claude', 'plugins', 'installed_plugins.json'), ' ');
    const empty = await lspAdapter.scan(ctx);
    assert.deepEqual(
      empty.findings.map(f => [f.code, f.severity]),
      [['empty-config', 'info']],
    );
  }));

test('malformed shared file gives one finding without --lsp too', async () =>
  fixture(async ctx => {
    await put(join(ctx.home, '.config', 'opencode', 'opencode.json'), '{');
    const report = await scan(ctx, [opencodeAdapter]);
    assert.equal(report.findings.filter(f => f.code === 'malformed-config').length, 1);
  }));

test('each Claude plugin manifest declaring servers is evidence, even with a repeated name', async () =>
  fixture(async ctx => {
    const first = cacheDir(ctx, 'official', 'a', '1.0.0');
    const second = cacheDir(ctx, 'official', 'b', '1.0.0');
    await put(join(ctx.home, '.claude', 'plugins', 'installed_plugins.json'), {
      version: 2,
      plugins: {
        'a@official': [{ scope: 'user', installPath: first }],
        'b@official': [{ scope: 'user', installPath: second }],
      },
    });
    for (const dir of [first, second]) await put(join(dir, '.claude-plugin', 'plugin.json'), { lspServers: { pyright: {} } });
    await put(join(ctx.home, '.claude', 'settings.json'), { enabledPlugins: { 'a@official': true, 'b@official': true } });
    const tool = find((await lspAdapter.scan(ctx)).tools, 'claude-code');
    assert.deepEqual(lsp(tool), [['pyright', 'user']]);
    for (const dir of [first, second]) assert.ok(tool?.evidence.some(e => e.path === join(dir, '.claude-plugin', 'plugin.json')));
  }));
