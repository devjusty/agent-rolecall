import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReadonlyFs } from '../src/fs.js';
import { scan } from '../src/scan.js';
import { adapter as claude } from '../src/adapters/claude.js';
import { adapter as opencode } from '../src/adapters/opencode.js';
import { adapter as codex } from '../src/adapters/codex.js';
import { adapter as cursor } from '../src/adapters/cursor.js';
import { adapter as cline } from '../src/adapters/cline.js';
import { adapter as windsurf } from '../src/adapters/windsurf.js';
import { adapter as devin } from '../src/adapters/devin.js';
import { adapter as grok } from '../src/adapters/grok.js';
import { adapter as generic } from '../src/adapters/generic.js';
import { run } from '../src/cli.js';
import type { ScanContext } from '../src/model.js';

async function fixture(run: (ctx: ScanContext) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'inventory-agents-'));
  const home = join(root, 'home'), cwd = join(root, 'work');
  await mkdir(home); await mkdir(cwd);
  try {
    await run({ home, cwd, platform: 'linux', env: { PATH: '' }, fs: createReadonlyFs(),
      probe: { async run() { return { stdout: '', error: 'unavailable' }; } } });
  } finally { await rm(root, { recursive: true, force: true }); }
}

test('Claude scopes settings, skills, hooks and plugins without leaking commands', async () => fixture(async ctx => {
  await mkdir(join(ctx.home, '.claude', 'skills', 'review'), { recursive: true });
  await mkdir(join(ctx.cwd, '.claude'), { recursive: true });
  await writeFile(join(ctx.home, '.claude', 'settings.json'), JSON.stringify({
    hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: 'echo secret-token' }] }] },
    enabledPlugins: { 'example@marketplace': true },
  }));
  await writeFile(join(ctx.cwd, '.claude', 'settings.local.json'), '{}');
  const report = await scan(ctx, [claude]);
  const tool = report.tools[0];
  assert.equal(tool.status, 'footprint');
  assert.ok(tool.components.some(c => c.kind === 'skill' && c.name === 'review'));
  assert.ok(tool.components.some(c => c.kind === 'hook' && c.name === 'PreToolUse'));
  assert.ok(tool.components.some(c => c.kind === 'plugin' && c.name === 'example@marketplace'));
  assert.equal(JSON.stringify(report).includes('echo secret-token'), false);
  assert.ok(tool.evidence.some(e => e.scope === 'project'));
}));

test('OpenCode accepts comments and trailing commas while preserving plugin/skill evidence', async () => fixture(async ctx => {
  await mkdir(join(ctx.home, '.config', 'opencode', 'skills', 'audit'), { recursive: true });
  await mkdir(join(ctx.cwd, '.opencode', 'plugins'), { recursive: true });
  await writeFile(join(ctx.home, '.config', 'opencode', 'opencode.jsonc'), '{ // hi\n "plugin": ["example-plugin",], }');
  await writeFile(join(ctx.cwd, '.opencode', 'plugins', 'local.ts'), 'export default {}');
  const report = await scan(ctx, [opencode]);
  assert.equal(report.findings.some(f => f.code === 'malformed-config'), false);
  assert.ok(report.tools[0].components.some(c => c.kind === 'skill' && c.name === 'audit'));
  assert.ok(report.tools[0].components.some(c => c.kind === 'plugin' && c.name === 'local.ts'));
}));

test('Codex respects CODEX_HOME, reports malformed TOML and isolates other adapters', async () => fixture(async ctx => {
  ctx.env.CODEX_HOME = join(ctx.home, 'custom-codex');
  await mkdir(join(ctx.env.CODEX_HOME, 'skills', 'design'), { recursive: true });
  await writeFile(join(ctx.env.CODEX_HOME, 'config.toml'), 'bad = [');
  await mkdir(join(ctx.cwd, '.codex'));
  await writeFile(join(ctx.cwd, '.codex', 'config.toml'), 'model = "some-model"');
  const report = await scan(ctx, [codex, opencode]);
  assert.equal(report.tools[0].id, 'codex');
  assert.equal(report.tools[0].status, 'footprint');
  assert.ok(report.findings.some(f => f.code === 'malformed-config' && f.toolId === 'codex'));
  assert.ok(report.tools[0].components.some(c => c.kind === 'skill' && c.name === 'design'));
}));

test('Cursor, Cline and Windsurf own distinct local evidence', async () => fixture(async ctx => {
  await mkdir(join(ctx.cwd, '.cursor', 'skills', 'review'), { recursive: true });
  await mkdir(join(ctx.cwd, '.cursor-plugin'), { recursive: true });
  await writeFile(join(ctx.cwd, '.cursor', 'hooks.json'), '{"hooks":{"beforeShellExecution":[]}}');
  await writeFile(join(ctx.cwd, '.cursor-plugin', 'plugin.json'), '{"name":"test-plugin"}');
  await mkdir(join(ctx.cwd, '.cline', 'skills', 'fix'), { recursive: true });
  await writeFile(join(ctx.cwd, '.clinerules'), 'never disclose a secret');
  await mkdir(join(ctx.cwd, '.windsurf', 'rules'), { recursive: true });
  await writeFile(join(ctx.cwd, '.windsurf', 'rules', 'review.md'), 'rule');
  const report = await scan(ctx, [cursor, cline, windsurf, devin, grok, generic]);
  assert.deepEqual(report.tools.map(t => t.id), ['cline', 'cursor', 'windsurf']);
  assert.ok(report.tools.find(t => t.id === 'cursor')?.components.some(c => c.kind === 'hook'));
  assert.ok(report.tools.find(t => t.id === 'cursor')?.components.some(c => c.kind === 'plugin'));
  assert.ok(report.tools.find(t => t.id === 'cline')?.components.some(c => c.name === '.clinerules'));
  assert.equal(JSON.stringify(report).includes('never disclose'), false);
}));

test('Devin and Grok are separate config footprints, generic only reports unclaimed directories', async () => fixture(async ctx => {
  await mkdir(join(ctx.cwd, '.devin', 'skills', 'review'), { recursive: true });
  await writeFile(join(ctx.cwd, '.devin', 'config.json'), '{}');
  await mkdir(join(ctx.cwd, '.grok', 'plugins'), { recursive: true });
  await writeFile(join(ctx.cwd, '.grok', 'config.toml'), '[models]\ndefault = "grok-build"');
  await mkdir(join(ctx.cwd, '.agents', 'skills', 'unclaimed'), { recursive: true });
  const report = await scan(ctx, [devin, grok, generic]);
  assert.deepEqual(report.tools.map(t => t.id), ['devin', 'generic', 'grok']);
  assert.equal(report.tools.find(t => t.id === 'devin')?.status, 'footprint');
  assert.equal(report.tools.find(t => t.id === 'grok')?.status, 'footprint');
  assert.equal(report.tools.find(t => t.id === 'generic')?.evidence[0].confidence, 'inferred');
}));

test('plugin specifications omit URL credentials and queries', async () => fixture(async ctx => {
  await mkdir(join(ctx.home, '.config', 'opencode'), { recursive: true });
  await mkdir(join(ctx.cwd, '.cursor-plugin'), { recursive: true });
  await writeFile(join(ctx.home, '.config', 'opencode', 'opencode.json'),
    JSON.stringify({ plugin: ['git+https://CANARY@example.invalid/repo', 'https://example.invalid/?access_token=CANARY'] }));
  await writeFile(join(ctx.cwd, '.cursor-plugin', 'plugin.json'),
    JSON.stringify({ name: 'https://example.invalid/?access_token=CANARY' }));
  const report = await scan(ctx, [opencode, cursor]);
  assert.equal(JSON.stringify(report).includes('CANARY'), false);
  assert.ok(report.tools.some(tool => tool.id === 'opencode'));
}));

test('Cursor includes user hook config and skill directories without manifests trigger missing-reference', async () => fixture(async ctx => {
  await mkdir(join(ctx.home, '.cursor'), { recursive: true });
  await writeFile(join(ctx.home, '.cursor', 'hooks.json'), '{"hooks":{"beforeShellExecution":[]}}');
  await mkdir(join(ctx.cwd, '.cursor', 'skills', 'unfinished'), { recursive: true });
  const report = await scan(ctx, [cursor]);
  const tool = report.tools[0];
  assert.ok(tool.components.some(component => component.kind === 'hook' && component.source.scope === 'user'));
  assert.ok(tool.components.some(component => component.kind === 'skill' && component.status === 'missing'));
  assert.ok(report.findings.some(finding => finding.code === 'missing-reference' && finding.toolId === 'cursor'));
}));

test('disabled Claude plugins are not reported as configured capabilities', async () => fixture(async ctx => {
  await mkdir(join(ctx.home, '.claude'));
  await writeFile(join(ctx.home, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'off@market': false } }));
  const tool = (await scan(ctx, [claude])).tools[0];
  assert.equal(tool.components.some(component => component.name === 'off@market'), false);
  assert.equal(tool.capabilities.includes('plugins'), false);
}));

test('fx uses FX_HOME profile and discovers scoped configuration and skills without values', async () => fixture(async ctx => {
  const profile = join(ctx.home, 'alternate-fx');
  ctx.env.FX_HOME = profile;
  await mkdir(join(profile, 'skills', 'review'), { recursive: true });
  await mkdir(join(ctx.home, '.fx'), { recursive: true });
  await mkdir(join(ctx.home, '.agents', 'skills', 'shared'), { recursive: true });
  await mkdir(join(ctx.cwd, '.fx', 'skills', 'design'), { recursive: true });
  await mkdir(join(ctx.cwd, '.agents', 'skills', 'local'), { recursive: true });
  for (const skill of [join(profile, 'skills', 'review'), join(ctx.home, '.agents', 'skills', 'shared'),
    join(ctx.cwd, '.fx', 'skills', 'design'), join(ctx.cwd, '.agents', 'skills', 'local')]) {
    await writeFile(join(skill, 'SKILL.md'), '# Skill');
  }
  await writeFile(join(profile, 'settings.json'), '{}');
  await writeFile(join(profile, 'mcp.json'), '{}');
  await writeFile(join(profile, 'AGENTS.md'), 'do not reveal CANARY');
  await writeFile(join(ctx.home, '.fx', 'settings.json'), '{}');
  await writeFile(join(ctx.cwd, '.fx.json'), '{"token":"CANARY"}');
  await writeFile(join(ctx.cwd, '.mcp.json'), '{}');
  const output: string[] = [];
  assert.equal(await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text),
    stderr() {}, async writeFile() {} }), 0);
  const report = JSON.parse(output[0]);
  const fx = report.tools.find((tool: { id: string }) => tool.id === 'fx');
  assert.equal(fx?.status, 'footprint');
  assert.ok(fx.evidence.some((source: { scope: string; path: string }) => source.scope === 'user' && source.path.includes('alternate-fx')));
  assert.ok(fx.evidence.some((source: { scope: string }) => source.scope === 'project'));
  assert.deepEqual(fx.components.filter((component: { kind: string }) => component.kind === 'skill').map((component: { name: string }) => component.name).sort(),
    ['design', 'local', 'review', 'shared']);
  assert.equal(output[0].includes('CANARY'), false);
  assert.equal(fx.evidence.some((source: { path: string }) => source.path.includes('/.fx/settings.json')), false);
}));

test('Crush inventories executable, XDG/project config, skills, plugins and hook events without scripts', async () => fixture(async ctx => {
  const xdg = join(ctx.home, 'custom-config');
  const bin = join(ctx.home, 'bin');
  ctx.env.XDG_CONFIG_HOME = xdg;
  ctx.env.PATH = bin;
  await mkdir(bin);
  await writeFile(join(bin, 'crush'), '#!/bin/sh\nexit 4\n', { mode: 0o755 });
  await chmod(join(bin, 'crush'), 0o755);
  await mkdir(join(xdg, 'crush', 'skills', 'global'), { recursive: true });
  await mkdir(join(xdg, 'crush', 'plugins'), { recursive: true });
  await mkdir(join(ctx.cwd, '.crush', 'skills', 'local'), { recursive: true });
  await mkdir(join(ctx.cwd, '.crush', 'plugins'), { recursive: true });
  await writeFile(join(xdg, 'crush', 'skills', 'global', 'SKILL.md'), '# Skill');
  await writeFile(join(ctx.cwd, '.crush', 'skills', 'local', 'SKILL.md'), '# Skill');
  await writeFile(join(xdg, 'crush', 'plugins', 'private.sh'), 'echo PLUGIN_CANARY');
  await writeFile(join(ctx.cwd, '.crush', 'plugins', 'private.sh'), 'echo PLUGIN_CANARY');
  await writeFile(join(xdg, 'crush', 'crushrc'), 'echo RC_CANARY');
  await writeFile(join(ctx.cwd, '.crushrc'), 'echo RC_CANARY');
  await writeFile(join(xdg, 'crush', 'crush.json'), JSON.stringify({ hooks: { PreToolUse: [{ command: 'echo HOOK_CANARY' }] } }));
  await writeFile(join(ctx.cwd, '.crush.json'), JSON.stringify({ hooks: { TurnEnd: [{ command: 'echo HOOK_CANARY' }] } }));
  const output: string[] = [];
  assert.equal(await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text),
    stderr() {}, async writeFile() {} }), 0);
  const report = JSON.parse(output[0]);
  const crush = report.tools.filter((tool: { id: string }) => tool.id === 'crush');
  assert.equal(crush.length, 1);
  assert.equal(crush[0].status, 'installed');
  assert.ok(crush[0].evidence.some((source: { kind: string }) => source.kind === 'executable'));
  assert.ok(crush[0].components.some((component: { name: string; source: { scope: string } }) =>
    component.name === 'crushrc' && component.source.scope === 'user'));
  assert.ok(crush[0].components.some((component: { name: string; source: { scope: string } }) =>
    component.name === '.crushrc' && component.source.scope === 'project'));
  assert.deepEqual(crush[0].components.filter((component: { kind: string }) => component.kind === 'hook')
    .map((component: { name: string }) => component.name).sort(), ['PreToolUse', 'TurnEnd']);
  assert.deepEqual(crush[0].components.filter((component: { kind: string }) => component.kind === 'skill')
    .map((component: { name: string }) => component.name).sort(), ['global', 'local']);
  assert.equal(crush[0].components.filter((component: { kind: string }) => component.kind === 'plugin').length, 2);
  for (const secret of ['RC_CANARY', 'HOOK_CANARY', 'PLUGIN_CANARY']) assert.equal(output[0].includes(secret), false);
}));

test('malformed Crush JSON preserves executable, package and valid configuration evidence', async () => fixture(async ctx => {
  const bin = join(ctx.home, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'crush'), '#!/bin/sh\nexit 4\n', { mode: 0o755 });
  await chmod(join(bin, 'crush'), 0o755);
  ctx.env.PATH = bin;
  ctx.probe.run = async source => source === 'npm'
    ? { stdout: JSON.stringify({ dependencies: { '@charmland/crush': { version: '1.0.0' } } }) }
    : { stdout: '', error: 'unavailable' };
  await writeFile(join(ctx.cwd, '.crush.json'), '{');
  await writeFile(join(ctx.cwd, '.crushrc'), 'echo private');
  const output: string[] = [];
  assert.equal(await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text),
    stderr() {}, async writeFile() {} }), 0);
  const report = JSON.parse(output[0]);
  assert.ok(report.findings.some((finding: { code: string; toolId: string }) =>
    finding.code === 'malformed-config' && finding.toolId === 'crush'));
  const crush = report.tools.find((tool: { id: string }) => tool.id === 'crush');
  assert.equal(crush?.status, 'installed');
  assert.deepEqual(crush?.installSources, ['npm']);
  assert.ok(crush?.evidence.some((source: { kind: string }) => source.kind === 'executable'));
  assert.ok(crush?.evidence.some((source: { kind: string }) => source.kind === 'package'));
  assert.ok(crush?.components.some(
    (component: { name: string }) => component.name === '.crushrc'));
}));

test('FX_HOME excludes legacy profile skills when the project is the home directory', async () => fixture(async ctx => {
  ctx.cwd = ctx.home;
  ctx.env.FX_HOME = join(ctx.home, 'alternate-fx');
  await mkdir(join(ctx.home, '.fx', 'skills', 'legacy'), { recursive: true });
  await mkdir(join(ctx.env.FX_HOME, 'skills', 'active'), { recursive: true });
  await writeFile(join(ctx.home, '.fx', 'skills', 'legacy', 'SKILL.md'), '# Legacy');
  await writeFile(join(ctx.env.FX_HOME, 'skills', 'active', 'SKILL.md'), '# Active');
  const output: string[] = [];
  assert.equal(await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text),
    stderr() {}, async writeFile() {} }), 0);
  const fx = JSON.parse(output[0]).tools.find((tool: { id: string }) => tool.id === 'fx');
  assert.deepEqual(fx.components.filter((component: { kind: string }) => component.kind === 'skill')
    .map((component: { name: string }) => component.name), ['active']);
  assert.equal(fx.evidence.some((source: { path: string }) => source.path.includes('/.fx/skills')), false);
}));

test('Crush recognizes all documented JSON hook events and case-insensitive spellings safely', async () => fixture(async ctx => {
  await writeFile(join(ctx.cwd, '.crush.json'), JSON.stringify({
    hooks: { PostToolUseFailure: [{ command: 'echo CANARY' }], pre_tool_use: [{ command: 'echo CANARY' }],
      SessionStart: [], PermissionResult: [], PostCompact: [], unknown_secret_CANARY: [] },
  }));
  const output: string[] = [];
  assert.equal(await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text),
    stderr() {}, async writeFile() {} }), 0);
  const crush = JSON.parse(output[0]).tools.find((tool: { id: string }) => tool.id === 'crush');
  assert.deepEqual(crush.components.filter((component: { kind: string }) => component.kind === 'hook')
    .map((component: { name: string }) => component.name).sort(),
  ['PermissionResult', 'PostCompact', 'PostToolUseFailure', 'PreToolUse', 'SessionStart']);
  assert.equal(output[0].includes('CANARY'), false);
}));
