import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { claudeAdapter } from '../src/adapters/claude.js';
import { lspAdapter } from '../src/adapters/lsp.js';
import { opencodeAdapter } from '../src/adapters/opencode.js';
import { audit } from '../src/audit.js';
import { run } from '../src/cli.js';
import { createReadonlyFs } from '../src/fs.js';
import type { Report, ScanContext, Tool } from '../src/model.js';
import { sanitizeReport } from '../src/redact.js';
import { scan } from '../src/scan.js';
import { suggestions } from '../src/suggestions.js';
import { makeTempDir } from './helpers.js';

async function fixture(run: (ctx: ScanContext) => Promise<void>) {
  const root = await makeTempDir('inventory-findings-');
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

async function put(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}

test('config findings carry the component kinds a config can declare', async () =>
  fixture(async ctx => {
    await put(join(ctx.home, '.config', 'opencode', 'opencode.json'), '{');
    const { findings } = await opencodeAdapter.scan(ctx);
    const finding = findings.find(f => f.code === 'malformed-config');
    assert.deepEqual(finding?.kinds, ['mcp', 'lsp', 'plugin', 'hook']);
  }));

test('LSP-only config findings are tagged lsp', async () =>
  fixture(async ctx => {
    await put(join(ctx.cwd, '.kiro', 'settings', 'lsp.json'), '{');
    const { findings } = await lspAdapter.scan(ctx);
    assert.deepEqual(
      findings.map(f => [f.code, f.kinds]),
      [['malformed-config', ['lsp']]],
    );
  }));

test('skill link findings are tagged skill', async () =>
  fixture(async ctx => {
    const skills = join(ctx.home, '.claude', 'skills');
    await mkdir(skills, { recursive: true });
    await mkdir(join(ctx.home, 'elsewhere', 'escape'), { recursive: true });
    await symlink(join(ctx.home, 'elsewhere', 'escape'), join(skills, 'escape'));
    const { findings } = await claudeAdapter.scan(ctx);
    const finding = findings.find(f => f.code === 'skill-link-outside-roots');
    assert.deepEqual(finding?.kinds, ['skill']);
  }));

test('missing-reference findings are tagged with the missing component kind', () => {
  const source = { path: '/p', detector: 'x', confidence: 'confirmed' as const, scope: 'user' as const, kind: 'config' as const };
  const tool: Tool = {
    id: 't',
    name: 'T',
    category: 'agent',
    installed: false,
    footprint: true,
    evidence: [source],
    components: [
      { kind: 'skill', name: 's', source, status: 'missing', referencedPath: '/s' },
      { kind: 'hook', name: 'h', source, status: 'missing', referencedPath: '/h' },
    ],
    capabilities: [],
    installSources: [],
  };
  const findings = audit([tool], []);
  assert.deepEqual(
    findings.map(f => [f.code, f.kinds]).sort((a, b) => String(a[1]).localeCompare(String(b[1]))),
    [
      ['missing-reference', ['hook']],
      ['missing-reference', ['skill']],
    ],
  );
});

// Every finding code must be a deliberate decision: tagged with component kinds where it is
// emitted, or tool-level (no kinds). A new or removed code fails here until this list is updated.
const TAGGED = [
  'unreadable-config',
  'malformed-config',
  'empty-config',
  'unreadable-directory',
  'missing-reference',
  'skill-link-outside-roots',
  'mcp-command-missing',
  'duplicate-plugin',
  'duplicate-skill',
];
const TOOL_LEVEL = [
  'ambiguous-executable',
  'malformed-package-metadata',
  'package-source-unreadable',
  'package-source-unavailable',
  'package-not-on-path',
  'extra-package-copy',
  'leftover-node-versions',
  'dead-launcher',
  'duplicate-install',
  'adapter-error',
  'scan-incomplete',
];

async function sourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(entry => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return sourceFiles(path);
      return Promise.resolve(path.endsWith('.ts') ? [path] : []);
    }),
  );
  return nested.flat();
}

async function emittedCodes(): Promise<string[]> {
  const codes = new Set<string>();
  for (const file of await sourceFiles(resolve('src'))) {
    const text = await readFile(file, 'utf8');
    for (const match of text.matchAll(/code: ['"]([a-z-]+)['"]|finding\(['"]([a-z-]+)['"]/g)) codes.add(match[1] ?? match[2]);
  }
  return [...codes].sort();
}

test('every emitted finding code is tagged or declared tool-level', async () =>
  assert.deepEqual(await emittedCodes(), [...TAGGED, ...TOOL_LEVEL].sort()));

test('every finding code has a suggestion that sanitizing leaves alone', async () => {
  assert.deepEqual(Object.keys(suggestions).sort(), await emittedCodes());
  const findings = Object.entries(suggestions).map(([code, suggestion]) => ({ code, severity: 'info' as const, message: 'm', suggestion }));
  const report = { findings } as unknown as Report;
  assert.deepEqual(sanitizeReport(report), report);
});

test('findings in a report carry their suggestion', async () =>
  fixture(async ctx => {
    await put(join(ctx.home, '.config', 'opencode', 'opencode.json'), '{');
    const { findings } = await scan(ctx, [opencodeAdapter]);
    assert.deepEqual(
      findings.map(f => f.suggestion),
      [suggestions['malformed-config']],
    );
  }));

test('every tagged finding emitted by a full scan carries kinds', async () => {
  const output: string[] = [];
  const unreadable = async () => ({ error: 'unreadable' as const });
  const io = {
    stdout: (text: string) => output.push(text),
    stderr() {},
    async writeFile() {},
    context: {
      home: '/h',
      cwd: '/w',
      platform: 'linux' as const,
      env: { PATH: '' },
      fs: {
        stat: async () => ({ value: 'directory' as const }),
        readText: unreadable,
        list: unreadable,
        links: async () => ({}),
        readLink: async () => ({}),
        findOnPath: async () => [],
        deadLinks: async () => [],
      },
      probe: { run: async () => ({ stdout: '', error: 'unavailable' }) },
    },
  };
  // No focus flag, so nothing is filtered; the LSP adapter only runs under --lsp (a view), so scan it directly.
  await run(['--format', 'json'], io);
  const report = JSON.parse(output.join('')) as { findings: { code: string; message?: string; kinds?: string[] }[] };
  const findings = [...report.findings, ...(await lspAdapter.scan(io.context)).findings];
  const seen = new Set(findings.map(f => f.code));
  assert.ok(seen.has('unreadable-config') && seen.has('unreadable-directory'));
  // Rules directories are not a focus component, so their unreadable-directory findings stay tool-level by design.
  const rulesDirectory = (f: { code: string; message?: string }) =>
    f.code === 'unreadable-directory' && f.message?.startsWith('config directory');
  const untagged = findings.filter(f => TAGGED.includes(f.code) && !rulesDirectory(f) && !f.kinds?.length);
  assert.deepEqual(untagged, []);
});
