import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { lspAdapter } from '../src/adapters/lsp.js';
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

const lsp = (tool: Tool | undefined) =>
  (tool?.components ?? []).filter(c => c.kind === 'lsp').map(c => [c.name, c.source.scope]);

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
