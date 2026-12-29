import assert from 'node:assert/strict';
import { chmod, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { agentBrowserAdapter as agentBrowser } from '../src/adapters/agent-browser.js';
import { ampAdapter as amp } from '../src/adapters/amp.js';
import { antigravityAdapter as antigravityApp } from '../src/adapters/antigravity.js';
import { antigravityIdeAdapter as antigravityIde } from '../src/adapters/antigravity-ide.js';
import { archonAdapter as archon } from '../src/adapters/archon.js';
import { beadsAdapter as beads } from '../src/adapters/beads.js';
import { claudeAdapter as claude } from '../src/adapters/claude.js';
import { claudeDesktopAdapter as claudeDesktop } from '../src/adapters/claude-desktop.js';
import { clineAdapter as cline } from '../src/adapters/cline.js';
import { coderabbitAdapter as coderabbit } from '../src/adapters/coderabbit.js';
import { codexAdapter as codex } from '../src/adapters/codex.js';
import { copilotAdapter as copilot } from '../src/adapters/copilot.js';
import { crushAdapter as crush } from '../src/adapters/crush.js';
import { cursorAdapter as cursor } from '../src/adapters/cursor.js';
import { cursorAgentAdapter as cursorAgent } from '../src/adapters/cursor-agent.js';
import { devinAdapter as devin } from '../src/adapters/devin.js';
import { eccAdapter as ecc } from '../src/adapters/ecc.js';
import { fallowAdapter as fallow } from '../src/adapters/fallow.js';
import { geminiAdapter as gemini } from '../src/adapters/gemini.js';
import { genericAdapter as generic } from '../src/adapters/generic.js';
import { gooseAdapter as goose } from '../src/adapters/goose.js';
import { grokAdapter as grok } from '../src/adapters/grok.js';
import { gsdAdapter as gsd } from '../src/adapters/gsd.js';
import { headroomAdapter as headroom } from '../src/adapters/headroom.js';
import { headroomDesktopAdapter as headroomDesktop } from '../src/adapters/headroom-desktop.js';
import { herdrAdapter as herdr } from '../src/adapters/herdr.js';
import { impeccableAdapter as impeccable } from '../src/adapters/impeccable.js';
import { kiroAdapter as kiro } from '../src/adapters/kiro.js';
import { lmstudioAdapter as lmstudio } from '../src/adapters/lmstudio.js';
import { ollamaAdapter as ollama } from '../src/adapters/ollama.js';
import { omoAdapter as omo } from '../src/adapters/omo.js';
import { opencodeAdapter as opencode } from '../src/adapters/opencode.js';
import { opencodeDesktopAdapter as opencodeDesktop } from '../src/adapters/opencode-desktop.js';
import { reactDoctorAdapter as reactDoctor } from '../src/adapters/react-doctor.js';
import { router9Adapter as router9 } from '../src/adapters/router9.js';
import { vscodeAdapter } from '../src/adapters/vscode.js';
import { vscodeCopilotAdapter as vscodeCopilot } from '../src/adapters/vscode-copilot.js';
import { warpAdapter as warp } from '../src/adapters/warp.js';
import { windsurfAdapter as windsurf } from '../src/adapters/windsurf.js';
import { classify } from '../src/catalog.js';
import { run } from '../src/cli.js';
import { createReadonlyFs } from '../src/fs.js';
import type { Adapter, Report, ScanContext, Tool } from '../src/model.js';
import { renderTerminal } from '../src/render/terminal.js';
import { scan } from '../src/scan.js';
import { homebrewAdapter as homebrew } from '../src/sources/homebrew.js';
import { makeTempDir } from './helpers.js';

function toolOf(report: Report, id: string): Tool {
  const tool = report.tools.find(t => t.id === id);
  assert.ok(tool, `missing tool ${id}`);
  return tool;
}

const toolStates = (tools: Tool[]) => tools.map(tool => [tool.id, tool.installed, tool.footprint]);

async function fixture(run: (ctx: ScanContext) => Promise<void>) {
  const root = await makeTempDir('inventory-agents-');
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

test('Claude scopes settings, skills, hooks and plugins without leaking commands', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.claude', 'skills', 'review'), { recursive: true });
    await mkdir(join(ctx.cwd, '.claude'), { recursive: true });
    await writeFile(
      join(ctx.home, '.claude', 'settings.json'),
      JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: 'echo secret-token' }] }] },
        enabledPlugins: { 'example@marketplace': true },
      }),
    );
    await writeFile(join(ctx.cwd, '.claude', 'settings.local.json'), '{}');
    const report = await scan(ctx, [claude]);
    const tool = report.tools[0];
    assert.equal(tool.footprint, true);
    assert.ok(tool.components.some(c => c.kind === 'skill' && c.name === 'review'));
    assert.ok(tool.components.some(c => c.kind === 'hook' && c.name === 'PreToolUse'));
    assert.ok(tool.components.some(c => c.kind === 'plugin' && c.name === 'example@marketplace'));
    assert.equal(JSON.stringify(report).includes('echo secret-token'), false);
    assert.ok(tool.evidence.some(e => e.scope === 'project'));
  }));

test('OpenCode accepts comments and trailing commas while preserving plugin/skill evidence', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.config', 'opencode', 'skills', 'audit'), { recursive: true });
    await mkdir(join(ctx.cwd, '.opencode', 'plugins'), { recursive: true });
    await writeFile(join(ctx.home, '.config', 'opencode', 'opencode.jsonc'), '{ // hi\n "plugin": ["example-plugin",], }');
    await writeFile(join(ctx.cwd, '.opencode', 'plugins', 'local.ts'), 'export default {}');
    const report = await scan(ctx, [opencode]);
    assert.equal(
      report.findings.some(f => f.code === 'malformed-config'),
      false,
    );
    assert.ok(report.tools[0].components.some(c => c.kind === 'skill' && c.name === 'audit'));
    assert.ok(report.tools[0].components.some(c => c.kind === 'plugin' && c.name === 'local.ts'));
  }));

test('GitHub Copilot in VS Code is found by its state and prompts folders, and shares .github files with the CLI', async () =>
  fixture(async ctx => {
    ctx.platform = 'darwin';
    await mkdir(join(ctx.cwd, '.github', 'skills', 'repo-skill'), { recursive: true });
    await writeFile(join(ctx.cwd, '.github', 'skills', 'repo-skill', 'SKILL.md'), '---\nname: repo-skill\n---\n');
    await writeFile(join(ctx.cwd, '.github', 'copilot-instructions.md'), '# rules\n');
    // Repository files alone show neither Copilot product.
    assert.deepEqual(toolStates((await scan(ctx, [vscodeCopilot, copilot])).tools), []);

    const user = join(ctx.home, 'Library', 'Application Support', 'Code - Insiders', 'User');
    await mkdir(join(user, 'globalStorage', 'github.copilot-chat'), { recursive: true });
    await mkdir(join(ctx.home, '.copilot'));
    await writeFile(join(ctx.home, '.copilot', 'config.json'), '{}');
    const report = await scan(ctx, [vscodeCopilot, copilot]);
    assert.deepEqual(toolStates(report.tools), [
      ['copilot-cli', false, true],
      ['vscode-copilot', false, true],
    ]);
    for (const id of ['vscode-copilot', 'copilot-cli']) {
      const tool = toolOf(report, id);
      assert.deepEqual(
        tool.components.filter(c => c.kind === 'skill').map(c => c.name),
        ['repo-skill'],
      );
      assert.ok(tool.evidence.some(e => e.path.endsWith('copilot-instructions.md')));
    }
    assert.ok(toolOf(report, 'vscode-copilot').evidence.some(e => e.path.endsWith(join('globalStorage', 'github.copilot-chat'))));
  }));

test('Codex reads the admin config, requirements and skills from its machine-wide folder', async () =>
  fixture(async ctx => {
    // Windows keeps it in %ProgramData%/OpenAI/Codex; /etc/codex elsewhere cannot be created in a test.
    ctx.platform = 'win32';
    ctx.env.ProgramData = join(ctx.home, 'ProgramData');
    const system = join(ctx.env.ProgramData, 'OpenAI', 'Codex');
    await mkdir(join(system, 'skills', 'admin-skill'), { recursive: true });
    await writeFile(join(system, 'skills', 'admin-skill', 'SKILL.md'), '---\nname: admin-skill\n---\n');
    await writeFile(join(system, 'config.toml'), '[mcp_servers.adminServer]\ncommand = "x"\n');
    await writeFile(join(system, 'requirements.toml'), 'allowed_approval_policies = ["never"]\n');
    const tool = toolOf(await scan(ctx, [codex]), 'codex');
    assert.equal(tool.installed, false);
    assert.equal(tool.footprint, true);
    const systemEvidence = tool.evidence.filter(e => e.scope === 'system').map(e => e.path.slice(system.length + 1));
    assert.deepEqual(systemEvidence.sort(), ['config.toml', 'requirements.toml', 'skills']);
    assert.deepEqual(
      tool.components.filter(c => c.kind === 'skill' || c.kind === 'mcp').map(c => [c.kind, c.name, c.source.scope]),
      [
        ['mcp', 'adminServer', 'system'],
        ['skill', 'admin-skill', 'system'],
      ],
    );
  }));

test('Codex respects CODEX_HOME, reports malformed TOML and isolates other adapters', async () =>
  fixture(async ctx => {
    ctx.env.CODEX_HOME = join(ctx.home, 'custom-codex');
    await mkdir(join(ctx.env.CODEX_HOME, 'skills', 'design'), { recursive: true });
    await writeFile(join(ctx.env.CODEX_HOME, 'config.toml'), 'bad = [');
    await mkdir(join(ctx.cwd, '.codex'));
    await writeFile(join(ctx.cwd, '.codex', 'config.toml'), 'model = "some-model"');
    const report = await scan(ctx, [codex, opencode]);
    assert.equal(report.tools[0].id, 'codex');
    assert.equal(report.tools[0].footprint, true);
    assert.ok(report.findings.some(f => f.code === 'malformed-config' && f.toolIds?.includes('codex')));
    assert.ok(report.tools[0].components.some(c => c.kind === 'skill' && c.name === 'design'));
  }));

test('Cursor, Cline and Windsurf own distinct local evidence', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.cwd, '.cursor', 'skills', 'review'), { recursive: true });
    await mkdir(join(ctx.cwd, '.cursor-plugin'), { recursive: true });
    await writeFile(join(ctx.cwd, '.cursor', 'hooks.json'), '{"hooks":{"beforeShellExecution":[]}}');
    await writeFile(join(ctx.cwd, '.cursor-plugin', 'plugin.json'), '{"name":"test-plugin"}');
    await mkdir(join(ctx.cwd, '.cline', 'skills', 'fix'), { recursive: true });
    await writeFile(join(ctx.cwd, '.clinerules'), 'never disclose a secret');
    await mkdir(join(ctx.cwd, '.windsurf', 'rules'), { recursive: true });
    await writeFile(join(ctx.cwd, '.windsurf', 'rules', 'review.md'), 'rule');
    const report = await scan(ctx, [cursor, cline, windsurf, devin, grok, generic]);
    assert.deepEqual(
      report.tools.map(t => t.id),
      ['cline', 'cursor', 'windsurf'],
    );
    assert.ok(report.tools.find(t => t.id === 'cursor')?.components.some(c => c.kind === 'hook'));
    assert.ok(report.tools.find(t => t.id === 'cursor')?.components.some(c => c.kind === 'plugin'));
    assert.ok(report.tools.find(t => t.id === 'cline')?.components.some(c => c.name === '.clinerules'));
    assert.equal(JSON.stringify(report).includes('never disclose'), false);
  }));

test('shared MCP files only add to a tool that its own files or executable already show', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.cursor'), { recursive: true });
    await mkdir(join(ctx.cwd, '.cursor'), { recursive: true });
    await writeFile(join(ctx.home, '.claude.json'), JSON.stringify({ mcpServers: { claudeGlobal: {} } }));
    await writeFile(join(ctx.home, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { cursorUser: {} } }));
    await writeFile(join(ctx.cwd, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { cursorProject: {} } }));
    await writeFile(join(ctx.cwd, '.mcp.json'), JSON.stringify({ mcpServers: { projectShared: {} } }));
    // Claude's and Cursor's files and a project .mcp.json alone must not make Grok Build or Copilot CLI appear.
    const borrowed = await scan(ctx, [grok, copilot]);
    assert.deepEqual(borrowed.tools, []);

    // A project .mcp.json alone does not make Claude Code appear either.
    await rm(join(ctx.home, '.claude.json'));
    assert.deepEqual((await scan(ctx, [claude])).tools, []);

    // Once a tool has its own evidence, the shared files' servers are listed under it.
    await mkdir(join(ctx.home, '.grok'), { recursive: true });
    await writeFile(join(ctx.home, '.grok', 'config.toml'), '');
    await mkdir(join(ctx.home, '.copilot'), { recursive: true });
    await writeFile(join(ctx.home, '.copilot', 'config.json'), '{}');
    const own = await scan(ctx, [grok, copilot]);
    const servers = (id: string) =>
      own.tools
        .find(tool => tool.id === id)
        ?.components.filter(component => component.kind === 'mcp')
        .map(component => component.name)
        .sort();
    assert.deepEqual(servers('grok'), ['cursorProject', 'cursorUser', 'projectShared']);
    assert.deepEqual(servers('copilot-cli'), ['projectShared']);
  }));

test('Grok Build desktop (formerly Cursor), its terminal agent and the Grok Build CLI are told apart', async () =>
  fixture(async ctx => {
    const localBin = join(ctx.home, '.local', 'bin');
    const appBin = join(ctx.home, 'app-bin');
    ctx.env.PATH = [localBin, appBin].join(delimiter);
    await mkdir(localBin, { recursive: true });
    await mkdir(appBin);
    const exe = async (dir: string, name: string) => {
      await writeFile(join(dir, name), '#!/bin/sh\nexit 4\n', { mode: 0o755 });
      await chmod(join(dir, name), 0o755);
    };
    // Terminal agent only: its `cursor` shim must not make the desktop app appear.
    await exe(localBin, 'cursor-agent');
    await exe(localBin, 'cursor');
    await mkdir(join(ctx.home, '.cursor'));
    await writeFile(join(ctx.home, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { shared: {} } }));
    await writeFile(join(ctx.home, '.cursor', 'cli-config.json'), '{"permissions":{"allow":[]}}');
    const agentOnly = await scan(ctx, [cursor, cursorAgent, grok]);
    // The desktop adapter still owns ~/.cursor/mcp.json, so it is a footprint, but not installed.
    assert.deepEqual(toolStates(agentOnly.tools), [
      ['cursor', false, true],
      ['cursor-agent', true, true],
    ]);
    assert.deepEqual(
      toolOf(agentOnly, 'cursor-agent')
        .components.filter(c => c.kind === 'mcp')
        .map(c => c.name),
      ['shared'],
    );

    // Desktop launchers `cursor` and `grok-build`, and its ~/.grok state folders, are the desktop app's evidence.
    await exe(appBin, 'grok-build');
    await exe(appBin, 'cursor');
    await mkdir(join(ctx.home, '.grok', 'build-desktop'), { recursive: true });
    await mkdir(join(ctx.home, '.grok', 'agent-host-daemon'));
    const both = await scan(ctx, [cursor, cursorAgent, grok]);
    const desktop = toolOf(both, 'cursor');
    assert.equal(desktop.name, 'Grok Build (formerly Cursor)');
    assert.equal(desktop.installed, true);
    assert.deepEqual(
      desktop.evidence.filter(e => e.kind === 'executable').map(e => e.path),
      [join(appBin, 'cursor'), join(appBin, 'grok-build')],
    );
    assert.deepEqual(
      desktop.evidence.filter(e => e.role === 'data').map(e => e.path),
      [join(ctx.home, '.grok', 'build-desktop'), join(ctx.home, '.grok', 'agent-host-daemon')],
    );
    // The desktop app's ~/.grok folders do not make the Grok Build CLI appear.
    assert.equal(
      both.tools.some(t => t.id === 'grok'),
      false,
    );
  }));

test('Grok Build desktop lists project rules and local plugins, and counts subagent folders', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.cwd, '.cursor', 'rules', 'nested'), { recursive: true });
    await writeFile(join(ctx.cwd, '.cursor', 'rules', 'style.mdc'), '---\nalwaysApply: true\n---\nnever disclose');
    await mkdir(join(ctx.home, '.cursor', 'plugins', 'local', 'my-plugin'), { recursive: true });
    await mkdir(join(ctx.home, '.cursor', 'plugins', 'cache', 'cursor-public', 'downloaded'), { recursive: true });
    await mkdir(join(ctx.home, '.cursor', 'agents'), { recursive: true });
    await writeFile(join(ctx.home, '.cursor', 'agents', 'reviewer.md'), '# Reviewer');
    const report = await scan(ctx, [cursor]);
    const desktop = toolOf(report, 'cursor');
    const names = (kind: string) => desktop.components.filter(c => c.kind === kind).map(c => c.name);
    assert.deepEqual(names('config'), ['style.mdc']);
    assert.deepEqual(names('plugin'), ['my-plugin']);
    assert.ok(desktop.basis?.includes('rules') && desktop.basis.includes('plugins') && desktop.basis.includes('data'));
    assert.ok(desktop.evidence.some(e => e.role === 'data' && e.path === join(ctx.home, '.cursor', 'agents')));
    assert.equal(JSON.stringify(report).includes('never disclose'), false);
  }));

test('Devin Desktop (formerly Windsurf) and Devin CLI are told apart; project .devin/ is shared', async () =>
  fixture(async ctx => {
    // Project .devin/ skills, rules and MCP alone show neither product.
    await mkdir(join(ctx.cwd, '.devin', 'skills', 'review'), { recursive: true });
    await writeFile(join(ctx.cwd, '.devin', 'skills', 'review', 'SKILL.md'), '# Review');
    await mkdir(join(ctx.cwd, '.devin', 'rules'), { recursive: true });
    await writeFile(join(ctx.cwd, '.devin', 'rules', 'style.md'), 'never disclose');
    await writeFile(join(ctx.cwd, '.devin', 'mcp_config.json'), JSON.stringify({ mcpServers: { projectDevin: {} } }));
    assert.deepEqual((await scan(ctx, [windsurf, devin])).tools, []);

    // Desktop launcher off PATH in ~/.codeium/windsurf/bin, plus its extensions folder.
    const bin = join(ctx.home, '.codeium', 'windsurf', 'bin');
    await mkdir(bin, { recursive: true });
    await writeFile(join(bin, 'devin-desktop'), '#!/bin/sh\nexit 4\n', { mode: 0o755 });
    await chmod(join(bin, 'devin-desktop'), 0o755);
    await mkdir(join(ctx.home, '.devin', 'extensions'), { recursive: true });
    const desktopOnly = await scan(ctx, [windsurf, devin]);
    assert.deepEqual(toolStates(desktopOnly.tools), [['windsurf', true, true]]);
    const desktop = toolOf(desktopOnly, 'windsurf');
    assert.equal(desktop.name, 'Devin Desktop (formerly Windsurf)');
    assert.deepEqual(
      desktop.evidence.filter(e => e.kind === 'executable').map(e => e.path),
      [join(bin, 'devin-desktop')],
    );
    const names = (tool: Tool, kind: string) => tool.components.filter(c => c.kind === kind).map(c => c.name);
    assert.deepEqual(names(desktop, 'skill'), ['review']);
    assert.deepEqual(names(desktop, 'mcp'), ['projectDevin']);
    assert.ok(names(desktop, 'config').includes('style.md'));

    // The CLI's own user config and skills folder show it; the shared project files then list under both.
    const user = join(ctx.home, '.config', 'devin');
    await mkdir(join(user, 'skills', 'global'), { recursive: true });
    await writeFile(join(user, 'skills', 'global', 'SKILL.md'), '# Global');
    await writeFile(join(user, 'config.json'), '{}');
    const both = await scan(ctx, [windsurf, devin]);
    const cli = toolOf(both, 'devin');
    assert.equal(cli.name, 'Devin CLI');
    assert.equal(cli.installed, false);
    assert.deepEqual(names(cli, 'skill').sort(), ['global', 'review']);
    assert.deepEqual(names(cli, 'mcp'), ['projectDevin']);
    assert.equal(JSON.stringify(both).includes('never disclose'), false);
  }));

test('Devin Desktop reads every release channel, admin folders, nested rules and AGENTS.md', async () =>
  fixture(async ctx => {
    const exe = async (dir: string, name: string) => {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, name), '#!/bin/sh\nexit 4\n', { mode: 0o755 });
      await chmod(join(dir, name), 0o755);
    };
    // `surf` counts only in a channel's bin folder, never on PATH.
    const pathBin = join(ctx.home, 'path-bin');
    ctx.env.PATH = pathBin;
    await exe(pathBin, 'surf');
    assert.deepEqual((await scan(ctx, [windsurf])).tools, []);
    const nextBin = join(ctx.home, '.codeium', 'windsurf-next', 'bin');
    await exe(nextBin, 'surf');
    await writeFile(join(ctx.home, '.codeium', 'windsurf-next', 'mcp_config.json'), JSON.stringify({ mcpServers: { nextServer: {} } }));
    await mkdir(join(ctx.home, '.codeium', 'windsurf-insiders', 'skills', 'insider'), { recursive: true });
    await writeFile(join(ctx.home, '.codeium', 'windsurf-insiders', 'skills', 'insider', 'SKILL.md'), '# Insider');
    const launcher = toolOf(await scan(ctx, [windsurf]), 'windsurf');
    assert.equal(launcher.installed, true);
    assert.deepEqual(
      launcher.evidence.filter(e => e.kind === 'executable').map(e => e.path),
      [join(nextBin, 'surf')],
    );

    // Admin rules (Windows ProgramData here, so the test needs no system folder).
    ctx.platform = 'win32';
    ctx.env.ProgramData = join(ctx.home, 'ProgramData');
    await mkdir(join(ctx.env.ProgramData, 'Devin', 'rules'), { recursive: true });
    await writeFile(join(ctx.env.ProgramData, 'Devin', 'rules', 'org.md'), 'never disclose');

    // Rules at the workspace root and in the current directory below it; AGENTS.md is shared.
    const pkg = join(ctx.cwd, 'packages', 'app');
    await mkdir(join(ctx.cwd, '.git'), { recursive: true });
    await mkdir(join(ctx.cwd, '.windsurf', 'rules'), { recursive: true });
    await writeFile(join(ctx.cwd, '.windsurf', 'rules', 'root.md'), 'r');
    await mkdir(join(pkg, '.devin', 'rules'), { recursive: true });
    await writeFile(join(pkg, '.devin', 'rules', 'app.md'), 'a');
    await writeFile(join(pkg, 'AGENTS.md'), '# Agents');
    ctx.cwd = pkg;

    const report = await scan(ctx, [windsurf]);
    const desktop = toolOf(report, 'windsurf');
    const names = (kind: string, scope?: string) =>
      desktop.components
        .filter(c => c.kind === kind && (!scope || c.source.scope === scope))
        .map(c => c.name)
        .sort();
    assert.deepEqual(names('mcp'), ['nextServer']);
    assert.deepEqual(names('skill'), ['insider']);
    assert.deepEqual(names('config', 'system'), ['org.md']);
    assert.deepEqual(names('config', 'project'), ['AGENTS.md', 'app.md', 'root.md']);
    assert.equal(JSON.stringify(report).includes('never disclose'), false);
  }));

test('a pre-2.0 Antigravity IDE install is found through its antigravity launcher, under the shared app entry', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, 'bin');
    ctx.env.PATH = bin;
    await mkdir(bin);
    await writeFile(join(bin, 'antigravity'), '#!/bin/sh\nexit 4\n', { mode: 0o755 });
    await chmod(join(bin, 'antigravity'), 0o755);
    const report = await scan(ctx, [antigravityApp, antigravityIde]);
    assert.deepEqual(toolStates(report.tools), [['antigravity', true, false]]);
    assert.equal(toolOf(report, 'antigravity').name, 'Antigravity app (2.0, or IDE before 2.0)');
  }));

test('Devin and Grok are separate config footprints, generic only reports unclaimed directories', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.cwd, '.devin', 'skills', 'review'), { recursive: true });
    await putFile(join(ctx.home, '.config', 'devin', 'config.json'), {});
    await mkdir(join(ctx.cwd, '.grok', 'plugins'), { recursive: true });
    await writeFile(join(ctx.cwd, '.grok', 'config.toml'), '[models]\ndefault = "grok-build"');
    await mkdir(join(ctx.cwd, '.agents', 'skills', 'unclaimed'), { recursive: true });
    const report = await scan(ctx, [devin, grok, generic]);
    assert.deepEqual(
      report.tools.map(t => t.id),
      ['devin', 'generic', 'grok'],
    );
    assert.equal(report.tools.find(t => t.id === 'devin')?.footprint, true);
    assert.equal(report.tools.find(t => t.id === 'grok')?.footprint, true);
    assert.equal(report.tools.find(t => t.id === 'generic')?.evidence[0].confidence, 'inferred');
  }));

test('plugin specifications omit URL credentials and queries', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.config', 'opencode'), { recursive: true });
    await mkdir(join(ctx.cwd, '.cursor-plugin'), { recursive: true });
    await writeFile(
      join(ctx.home, '.config', 'opencode', 'opencode.json'),
      JSON.stringify({ plugin: ['git+https://CANARY@example.invalid/repo', 'https://example.invalid/?access_token=CANARY'] }),
    );
    await writeFile(
      join(ctx.cwd, '.cursor-plugin', 'plugin.json'),
      JSON.stringify({ name: 'https://example.invalid/?access_token=CANARY' }),
    );
    const report = await scan(ctx, [opencode, cursor]);
    assert.equal(JSON.stringify(report).includes('CANARY'), false);
    assert.ok(report.tools.some(tool => tool.id === 'opencode'));
  }));

test('Cursor includes user hook config and skill directories without manifests trigger missing-reference', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.cursor'), { recursive: true });
    await writeFile(join(ctx.home, '.cursor', 'hooks.json'), '{"hooks":{"beforeShellExecution":[]}}');
    await mkdir(join(ctx.cwd, '.cursor', 'skills', 'unfinished'), { recursive: true });
    const report = await scan(ctx, [cursor]);
    const tool = report.tools[0];
    assert.ok(tool.components.some(component => component.kind === 'hook' && component.source.scope === 'user'));
    assert.ok(tool.components.some(component => component.kind === 'skill' && component.status === 'missing'));
    assert.ok(report.findings.some(finding => finding.code === 'missing-reference' && finding.toolIds?.includes('cursor')));
  }));

test('Claude Code honors an absolute CLAUDE_CONFIG_DIR for its user files and .claude.json', async () =>
  fixture(async ctx => {
    const dir = join(ctx.home, 'claude-alt');
    await mkdir(join(dir, 'skills', 'moved'), { recursive: true });
    await writeFile(join(dir, 'skills', 'moved', 'SKILL.md'), '---\nname: moved\n---\n');
    await writeFile(join(dir, '.claude.json'), JSON.stringify({ mcpServers: { movedServer: {} } }));
    // The default locations are ignored once the variable points elsewhere.
    await mkdir(join(ctx.home, '.claude', 'skills', 'stale'), { recursive: true });
    await writeFile(join(ctx.home, '.claude', 'skills', 'stale', 'SKILL.md'), '---\nname: stale\n---\n');
    ctx.env.CLAUDE_CONFIG_DIR = dir;
    const tool = toolOf(await scan(ctx, [claude]), 'claude-code');
    const names = (kind: string) => tool.components.filter(c => c.kind === kind).map(c => c.name);
    assert.deepEqual(names('skill'), ['moved']);
    assert.deepEqual(names('mcp'), ['movedServer']);
    assert.ok(tool.evidence.every(e => !e.path.includes(join('.claude', 'skills'))));

    // A relative value is ignored, so the default folder is used.
    ctx.env.CLAUDE_CONFIG_DIR = 'claude-alt';
    const fallback = toolOf(await scan(ctx, [claude]), 'claude-code');
    assert.deepEqual(
      fallback.components.filter(c => c.kind === 'skill').map(c => c.name),
      ['stale'],
    );
  }));

test('Claude Code plugins, skills and MCP servers turned off in its settings are marked', async () =>
  fixture(async ctx => {
    const user = join(ctx.home, '.claude');
    await putFile(join(user, 'settings.json'), {
      enabledPlugins: { 'on@market': true, 'off@market': false },
      skillOverrides: { hidden: 'off', quiet: 'name-only', back: 'off' },
      disabledMcpjsonServers: ['shared-off', 'user-on'],
    });
    await putFile(join(ctx.cwd, '.claude', 'settings.local.json'), { skillOverrides: { back: 'on' } });
    for (const skill of ['hidden', 'quiet', 'back']) await putFile(join(user, 'skills', skill, 'SKILL.md'));
    await putFile(join(ctx.home, '.claude.json'), {
      mcpServers: { 'user-on': {}, 'user-off': {} },
      projects: { [ctx.cwd]: { mcpServers: { 'local-off': {} }, disabledMcpServers: ['user-off', 'local-off'] } },
    });
    await putFile(join(ctx.cwd, '.mcp.json'), { mcpServers: { 'shared-on': {}, 'shared-off': {} } });
    const tool = toolOf(await scan(ctx, [claude]), 'claude-code');
    assert.deepEqual(states(tool, 'plugin'), ['off@market (off)', 'on@market']);
    assert.deepEqual(states(tool, 'skill'), ['back', 'hidden (off)', 'quiet']);
    // `disabledMcpjsonServers` applies only to `.mcp.json` servers, so `user-on` stays on.
    assert.deepEqual(states(tool, 'mcp'), ['local-off (off)', 'shared-off (off)', 'shared-on', 'user-off (off)', 'user-on']);
  }));

test('Claude Code synced plugins are listed once, with the state its settings give them', async () =>
  fixture(async ctx => {
    const user = join(ctx.home, '.claude');
    await writeSyncedPlugin(user, 'account', 'one', 'kept');
    await writeSyncedPlugin(user, 'account', 'two', 'dropped');
    await writeSyncedPlugin(user, 'account', 'three', 'untouched');
    await putFile(join(user, 'settings.json'), { enabledPlugins: { 'kept@synced': true, 'dropped@synced': false } });
    assert.deepEqual(states(toolOf(await scan(ctx, [claude]), 'claude-code'), 'plugin'), ['dropped (off)', 'kept', 'untouched']);
  }));

test('Claude Code hooks are marked off by disableAllHooks, by the setting that wins', async () =>
  fixture(async ctx => {
    const user = join(ctx.home, '.claude', 'settings.json');
    const project = join(ctx.cwd, '.claude', 'settings.json');
    const hooks = async () => states(toolOf(await scan(ctx, [claude]), 'claude-code'), 'hook');
    await putFile(user, { disableAllHooks: true, hooks: { Stop: [] } });
    assert.deepEqual(await hooks(), ['Stop (off)']);
    await putFile(project, { disableAllHooks: false });
    assert.deepEqual(await hooks(), ['Stop']);
  }));

test('Claude Code finds project files from a subfolder, by the rule for each file', async () =>
  fromSubfolder(async ({ put, found }) => {
    await put('CLAUDE.md');
    await put('.mcp.json');
    assert.deepEqual(await found(claude), []);
    await put('.claude/settings.json');
    await put('.claude/settings.local.json');
    await put('.claude/skills/one/SKILL.md');
    await put('packages/.claude/rules/two.md');
    await put('packages/web/CLAUDE.local.md');
    await put('packages/web/src/.claude/CLAUDE.md');
    await put('packages/web/src/.mcp.json');
    await put('AGENTS.md');
    // The shared settings.json is read only in the current folder; AGENTS.md only when there is no CLAUDE.md.
    assert.deepEqual((await found(claude)).sort(), [
      '.claude/settings.local.json',
      '.claude/skills',
      '.mcp.json',
      'CLAUDE.md',
      'packages/.claude/rules',
      'packages/web/CLAUDE.local.md',
      'packages/web/src/.claude/CLAUDE.md',
      'packages/web/src/.mcp.json',
    ]);
  }));

test('Claude Code keys its per-project servers by the repository root', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.cwd, '.git'));
    const cwd = join(ctx.cwd, 'pkg');
    await mkdir(cwd);
    await putFile(join(ctx.home, '.claude.json'), {
      projects: { [ctx.cwd]: { mcpServers: { root: {} } }, [cwd]: { mcpServers: { stale: {} } } },
    });
    assert.deepEqual(states(toolOf(await scan({ ...ctx, cwd }, [claude]), 'claude-code'), 'mcp'), ['root']);
  }));

test('Claude Code lists instructions and rules by name, and AGENTS.md when there is no CLAUDE.md', async () =>
  fixture(async ctx => {
    await putFile(join(ctx.home, '.claude', 'CLAUDE.md'), 'private-text');
    await putFile(join(ctx.home, '.claude', 'rules', 'style.md'), 'private-text');
    await putFile(join(ctx.home, '.claude', 'rules', 'notes.txt'), 'private-text');
    await putFile(join(ctx.cwd, 'AGENTS.md'), 'private-text');
    const report = await scan(ctx, [claude]);
    assert.deepEqual(states(toolOf(report, 'claude-code'), 'config'), ['AGENTS.md', 'CLAUDE.md', 'style.md']);
    assert.ok(!JSON.stringify(report).includes('private-text'));
  }));

test('Claude Code reads its admin folder', async () =>
  fixture(async ctx => {
    ctx.platform = 'win32';
    ctx.env.ProgramFiles = join(ctx.home, 'Program Files');
    const system = join(ctx.env.ProgramFiles, 'ClaudeCode');
    await putFile(join(ctx.home, '.claude', 'settings.json'), { hooks: { Stop: [] }, enabledPlugins: { 'mine@market': true } });
    await putFile(join(system, 'managed-settings.json'), {
      disableAllHooks: false,
      hooks: { SessionStart: [] },
      managedMcpServers: { offered: {} },
    });
    await putFile(join(system, 'managed-settings.d', '10-hooks.json'), { disableAllHooks: true });
    await putFile(join(system, 'managed-settings.d', 'ignored.txt'), 'x');
    await putFile(join(system, 'managed-mcp.json'), { mcpServers: { admin: {} } });
    await putFile(join(system, '.claude', 'skills', 'company', 'SKILL.md'));
    await putFile(join(system, 'CLAUDE.md'));
    const tool = toolOf(await scan(ctx, [claude]), 'claude-code');
    assert.deepEqual(states(tool, 'hook'), ['SessionStart (off)', 'Stop (off)']);
    assert.deepEqual([...scoped(tool, 'mcp'), ...scoped(tool, 'skill')], ['admin:system', 'offered:system', 'company:system']);
    assert.ok(tool.evidence.some(e => e.path === join(system, 'CLAUDE.md')));
    assert.ok(!JSON.stringify(tool).includes('ignored.txt'));
  }));

test('Claude Code native installs report their version from the launcher link', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, '.local', 'bin');
    const version = join(ctx.home, '.local', 'share', 'claude', 'versions', '2.1.358');
    await putFile(version);
    await chmod(version, 0o755);
    await mkdir(bin, { recursive: true });
    await symlink(version, join(bin, 'claude'));
    const tool = toolOf(await scan(ctx, [claude]), 'claude-code');
    assert.deepEqual([tool.installed, tool.version, tool.installSources], [true, '2.1.358', ['native-installer']]);
    await rm(join(bin, 'claude'));
    await symlink(join(ctx.home, 'elsewhere'), join(bin, 'claude'));
    await putFile(join(ctx.home, '.claude', 'settings.json'), {});
    const other = toolOf(await scan(ctx, [claude]), 'claude-code');
    assert.deepEqual([other.version, other.installSources], [undefined, []]);
  }));

test('Claude Desktop is its own entry with its own MCP servers', async () =>
  fixture(async ctx => {
    const entry = async (platform: NodeJS.Platform, env: NodeJS.ProcessEnv = {}) => {
      const { tools } = await scan({ ...ctx, platform, env: { PATH: '', ...env } }, [claudeDesktop, claude]);
      assert.ok(tools.every(tool => tool.id === 'claude-desktop'));
      return tools.flatMap(tool => [
        ...scoped(tool, 'mcp'),
        // A real app in /Applications on the machine running the tests is not part of this check.
        ...tool.evidence.filter(e => e.path.startsWith(ctx.home) && e.kind !== 'config').map(e => relative(ctx.home, e.path)),
      ]);
    };
    const windows = { APPDATA: join(ctx.home, 'Roaming'), LOCALAPPDATA: join(ctx.home, 'Local') };
    const config = 'claude_desktop_config.json';
    await putFile(join(ctx.home, 'Library', 'Application Support', 'Claude', config), { mcpServers: { mac: {} } });
    await putFile(join(ctx.home, 'Roaming', 'Claude', config), { mcpServers: { windows: {} } });
    await putFile(join(ctx.home, '.config', 'Claude', config), { mcpServers: { linux: {} } });
    const store = join('Local', 'Packages', 'Claude_pzs8sxrjxfjjc');
    await mkdir(join(ctx.home, store), { recursive: true });
    const app = join('Applications', 'Claude.app', 'Contents', 'MacOS', 'Claude');
    await putFile(join(ctx.home, app));
    await chmod(join(ctx.home, app), 0o755);
    assert.deepEqual(await entry('darwin'), ['mac:user', app, join('Library', 'Application Support', 'Claude')]);
    assert.deepEqual(await entry('win32', windows), ['windows:user', join('Roaming', 'Claude'), store]);
    assert.deepEqual(await entry('linux'), ['linux:user', join('.config', 'Claude')]);
  }));

test('Claude Desktop on Windows is installed when its execution alias points to its package', async () =>
  fixture(async ctx => {
    ctx.platform = 'win32';
    ctx.env.LOCALAPPDATA = join(ctx.home, 'Local');
    const alias = join(ctx.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'claude-desktop.exe');
    const real = ctx.fs;
    // An alias can only be read as a link: looking it up on PATH or following it fails.
    const pointingTo = (target: string) => {
      ctx.fs = { ...real, readLink: async path => (path === alias ? { value: target } : real.readLink(path)) };
      return scan(ctx, [claudeDesktop]);
    };
    const apps = 'C:\\Program Files\\WindowsApps\\';
    const tool = toolOf(await pointingTo(`${apps}Claude_19.39161.4.0_x64__pzs8sxrjxfjjc\\app\\Claude.exe`), 'claude-desktop');
    assert.deepEqual([tool.installed, tool.version, tool.installSources], [true, '19.39161.4.0', ['msix']]);
    assert.deepEqual(
      tool.evidence.map(e => [e.kind, e.path]),
      [['executable', alias]],
    );
    for (const other of [
      `${apps}Claude_19.39161.4.0_x64__someoneelse00\\app\\Claude.exe`,
      `${apps}Microsoft.DesktopAppInstaller_1.0.0.0_x64__8wekyb3d8bbwe\\Redirector.exe`,
    ])
      assert.deepEqual((await pointingTo(other)).tools, [], other);
  }));

test('Claude Desktop on Windows reads only the configuration in use', async () =>
  fixture(async ctx => {
    ctx.platform = 'win32';
    ctx.env.APPDATA = join(ctx.home, 'Roaming');
    ctx.env.LOCALAPPDATA = join(ctx.home, 'Local');
    const servers = async () => scoped(toolOf(await scan(ctx, [claudeDesktop]), 'claude-desktop'), 'mcp');
    const config = 'claude_desktop_config.json';
    const family = 'Claude_pzs8sxrjxfjjc';
    const packaged = join(ctx.env.LOCALAPPDATA, 'Packages', family, 'LocalCache', 'Roaming', 'Claude');
    const current = join(ctx.env.LOCALAPPDATA, 'Claude-Data', family);
    await putFile(join(ctx.env.APPDATA, 'Claude', config), { mcpServers: { oldest: {} } });
    await mkdir(packaged, { recursive: true });
    assert.deepEqual(await servers(), ['oldest:user']);
    await putFile(join(packaged, config), { mcpServers: { older: {} } });
    assert.deepEqual(await servers(), ['older:user']);
    await mkdir(current, { recursive: true });
    assert.deepEqual(await servers(), []);
    await putFile(join(current, config), { mcpServers: { current: {} } });
    assert.deepEqual(await servers(), ['current:user']);
  }));

test('Claude packages are recognized', () => {
  for (const name of ['claude-code', 'claude-code@latest']) assert.equal(classify('homebrew-cask', name)?.id, 'claude-code');
  assert.equal(classify('dpkg', 'claude-code')?.id, 'claude-code');
  assert.equal(classify('rpm', 'claude-code')?.id, 'claude-code');
  assert.equal(classify('homebrew-cask', 'claude')?.id, 'claude-desktop');
  assert.equal(classify('dpkg', 'claude-desktop')?.id, 'claude-desktop');
});

test('fx uses FX_HOME profile and discovers scoped configuration and skills without values', async () =>
  fixture(async ctx => {
    const profile = join(ctx.home, 'alternate-fx');
    ctx.env.FX_HOME = profile;
    await mkdir(join(profile, 'skills', 'review'), { recursive: true });
    await mkdir(join(ctx.home, '.fx'), { recursive: true });
    await mkdir(join(ctx.home, '.agents', 'skills', 'shared'), { recursive: true });
    await mkdir(join(ctx.cwd, '.fx', 'skills', 'design'), { recursive: true });
    await mkdir(join(ctx.cwd, '.agents', 'skills', 'local'), { recursive: true });
    for (const skill of [
      join(profile, 'skills', 'review'),
      join(ctx.home, '.agents', 'skills', 'shared'),
      join(ctx.cwd, '.fx', 'skills', 'design'),
      join(ctx.cwd, '.agents', 'skills', 'local'),
    ]) {
      await writeFile(join(skill, 'SKILL.md'), '# Skill');
    }
    await writeFile(join(profile, 'settings.json'), '{}');
    await writeFile(join(profile, 'mcp.json'), '{}');
    await writeFile(join(profile, 'AGENTS.md'), 'do not reveal CANARY');
    await writeFile(join(ctx.home, '.fx', 'settings.json'), '{}');
    await writeFile(join(ctx.cwd, '.fx.json'), '{"token":"CANARY"}');
    await writeFile(join(ctx.cwd, '.mcp.json'), '{}');
    const output: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const report = JSON.parse(output[0]);
    const fx = report.tools.find((tool: { id: string }) => tool.id === 'fx');
    assert.equal(fx?.footprint, true);
    assert.ok(
      fx.evidence.some((source: { scope: string; path: string }) => source.scope === 'user' && source.path.includes('alternate-fx')),
    );
    assert.ok(fx.evidence.some((source: { scope: string }) => source.scope === 'project'));
    assert.deepEqual(
      fx.components
        .filter((component: { kind: string }) => component.kind === 'skill')
        .map((component: { name: string }) => component.name)
        .sort(),
      ['design', 'review'],
    );
    // Shared .agents/skills roots belong to the unattributed `generic` entry, never to fx.
    const shared = report.tools.find((tool: { id: string }) => tool.id === 'generic');
    assert.deepEqual(
      shared.components
        .filter((component: { kind: string }) => component.kind === 'skill')
        .map((component: { name: string }) => component.name)
        .sort(),
      ['local', 'shared'],
    );
    assert.equal(output[0].includes('CANARY'), false);
    assert.equal(
      fx.evidence.some((source: { path: string }) => source.path.includes('/.fx/settings.json')),
      false,
    );
  }));

test('Crush inventories executable, XDG/project config, skills, plugins and hook events without scripts', async () =>
  fixture(async ctx => {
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
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const report = JSON.parse(output[0]);
    const crush = report.tools.filter((tool: { id: string }) => tool.id === 'crush');
    assert.equal(crush.length, 1);
    assert.equal(crush[0].installed, true);
    assert.ok(crush[0].evidence.some((source: { kind: string }) => source.kind === 'executable'));
    assert.ok(
      crush[0].components.some(
        (component: { name: string; source: { scope: string } }) => component.name === 'crushrc' && component.source.scope === 'user',
      ),
    );
    assert.ok(
      crush[0].components.some(
        (component: { name: string; source: { scope: string } }) => component.name === '.crushrc' && component.source.scope === 'project',
      ),
    );
    assert.deepEqual(
      crush[0].components
        .filter((component: { kind: string }) => component.kind === 'hook')
        .map((component: { name: string }) => component.name)
        .sort(),
      ['PreToolUse', 'TurnEnd'],
    );
    assert.deepEqual(
      crush[0].components
        .filter((component: { kind: string }) => component.kind === 'skill')
        .map((component: { name: string }) => component.name)
        .sort(),
      ['global', 'local'],
    );
    assert.equal(crush[0].components.filter((component: { kind: string }) => component.kind === 'plugin').length, 2);
    for (const secret of ['RC_CANARY', 'HOOK_CANARY', 'PLUGIN_CANARY']) assert.equal(output[0].includes(secret), false);
  }));

test('malformed Crush JSON preserves executable, package and valid configuration evidence', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'crush'), '#!/bin/sh\nexit 4\n', { mode: 0o755 });
    await chmod(join(bin, 'crush'), 0o755);
    ctx.env.PATH = bin;
    ctx.probe.run = async source =>
      source === 'npm'
        ? { stdout: JSON.stringify({ dependencies: { '@charmland/crush': { version: '1.0.0' } } }) }
        : { stdout: '', error: 'unavailable' };
    await writeFile(join(ctx.cwd, '.crush.json'), '{');
    await writeFile(join(ctx.cwd, '.crushrc'), 'echo private');
    const output: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const report = JSON.parse(output[0]);
    assert.ok(
      report.findings.some(
        (finding: { code: string; toolIds?: string[] }) => finding.code === 'malformed-config' && finding.toolIds?.includes('crush'),
      ),
    );
    const crush = report.tools.find((tool: { id: string }) => tool.id === 'crush');
    assert.equal(crush?.installed, true);
    assert.deepEqual(crush?.installSources, ['npm']);
    assert.ok(crush?.evidence.some((source: { kind: string }) => source.kind === 'executable'));
    assert.ok(crush?.evidence.some((source: { kind: string }) => source.kind === 'package'));
    assert.ok(crush?.components.some((component: { name: string }) => component.name === '.crushrc'));
  }));

test('FX_HOME excludes legacy profile skills when the project is the home directory', async () =>
  fixture(async ctx => {
    ctx.cwd = ctx.home;
    ctx.env.FX_HOME = join(ctx.home, 'alternate-fx');
    await mkdir(join(ctx.home, '.fx', 'skills', 'legacy'), { recursive: true });
    await mkdir(join(ctx.env.FX_HOME, 'skills', 'active'), { recursive: true });
    await writeFile(join(ctx.home, '.fx', 'skills', 'legacy', 'SKILL.md'), '# Legacy');
    await writeFile(join(ctx.env.FX_HOME, 'skills', 'active', 'SKILL.md'), '# Active');
    const output: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const fx = JSON.parse(output[0]).tools.find((tool: { id: string }) => tool.id === 'fx');
    assert.deepEqual(
      fx.components
        .filter((component: { kind: string }) => component.kind === 'skill')
        .map((component: { name: string }) => component.name),
      ['active'],
    );
    assert.equal(
      fx.evidence.some((source: { path: string }) => source.path.includes('/.fx/skills')),
      false,
    );
  }));

test('Crush recognizes all documented JSON hook events and case-insensitive spellings safely', async () =>
  fixture(async ctx => {
    await writeFile(
      join(ctx.cwd, '.crush.json'),
      JSON.stringify({
        hooks: {
          PostToolUseFailure: [{ command: 'echo CANARY' }],
          pre_tool_use: [{ command: 'echo CANARY' }],
          SessionStart: [],
          PermissionResult: [],
          PostCompact: [],
          unknown_secret_CANARY: [],
        },
      }),
    );
    const output: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const crush = JSON.parse(output[0]).tools.find((tool: { id: string }) => tool.id === 'crush');
    assert.deepEqual(
      crush.components
        .filter((component: { kind: string }) => component.kind === 'hook')
        .map((component: { name: string }) => component.name)
        .sort(),
      ['PermissionResult', 'PostCompact', 'PostToolUseFailure', 'PreToolUse', 'SessionStart'],
    );
    assert.equal(output[0].includes('CANARY'), false);
  }));

test('Gemini CLI inventories executable, GEMINI_CLI_HOME, GEMINI.md, skills, hooks and extensions without secrets', async () =>
  fixture(async ctx => {
    const customHome = join(ctx.home, 'custom-gemini-home');
    const bin = join(ctx.home, 'bin');
    ctx.env.GEMINI_CLI_HOME = customHome;
    ctx.env.PATH = bin;
    await mkdir(bin);
    await writeFile(join(bin, 'gemini'), '#!/bin/sh\nexit 4\n', { mode: 0o755 });
    await chmod(join(bin, 'gemini'), 0o755);
    await mkdir(join(ctx.home, '.gemini'), { recursive: true });
    await writeFile(join(ctx.home, '.gemini', 'settings.json'), '{}');
    await mkdir(join(customHome, '.gemini', 'skills', 'global-skill'), { recursive: true });
    await mkdir(join(customHome, '.gemini', 'hooks'), { recursive: true });
    await mkdir(join(customHome, '.gemini', 'extensions', 'my-ext'), { recursive: true });
    await mkdir(join(ctx.cwd, '.gemini', 'skills', 'local-skill'), { recursive: true });
    await mkdir(join(ctx.cwd, '.gemini', 'hooks'), { recursive: true });
    await writeFile(join(customHome, '.gemini', 'skills', 'global-skill', 'SKILL.md'), '# Skill');
    await writeFile(join(ctx.cwd, '.gemini', 'skills', 'local-skill', 'SKILL.md'), '# Skill');
    await writeFile(join(customHome, '.gemini', 'hooks', 'check.sh'), 'echo HOOK_CANARY');
    await writeFile(join(ctx.cwd, '.gemini', 'hooks', 'local.sh'), 'echo HOOK_CANARY');
    await writeFile(join(customHome, '.gemini', 'GEMINI.md'), 'secret GEMINI_CANARY');
    await writeFile(join(ctx.cwd, 'GEMINI.md'), 'secret GEMINI_CANARY');
    await writeFile(
      join(customHome, '.gemini', 'settings.json'),
      JSON.stringify({
        hooks: {
          SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: 'echo CMD_CANARY' }] }],
          BeforeTool: [{ matcher: 'write_file', hooks: [{ type: 'command', command: 'echo CMD_CANARY' }] }],
          unknown_secret_CANARY: [],
        },
      }),
    );
    await writeFile(
      join(ctx.cwd, '.gemini', 'settings.json'),
      JSON.stringify({
        hooks: { AfterTool: [{ matcher: '*', hooks: [{ type: 'command', command: 'echo CMD_CANARY' }] }] },
      }),
    );
    const output: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const report = JSON.parse(output[0]);
    const gemini = report.tools.find((tool: { id: string }) => tool.id === 'gemini-cli');
    assert.equal(gemini?.installed, true);
    assert.ok(gemini.evidence.some((source: { kind: string }) => source.kind === 'executable'));
    assert.equal(
      gemini.evidence.some((source: { path: string }) => source.path === join(ctx.home, '.gemini', 'settings.json')),
      false,
    );
    assert.ok(gemini.evidence.some((source: { path: string }) => source.path.includes('custom-gemini-home')));
    assert.deepEqual(
      gemini.components
        .filter((component: { kind: string }) => component.kind === 'skill')
        .map((component: { name: string }) => component.name)
        .sort(),
      ['global-skill', 'local-skill'],
    );
    assert.deepEqual(
      gemini.components
        .filter((component: { kind: string; status?: string }) => component.kind === 'hook' && component.status === 'unverified')
        .map((component: { name: string }) => component.name)
        .sort(),
      ['AfterTool', 'BeforeTool', 'SessionStart'],
    );
    assert.ok(
      gemini.components.some((component: { kind: string; name: string }) => component.kind === 'plugin' && component.name === 'my-ext'),
    );
    assert.ok(
      gemini.components.some(
        (component: { kind: string; name: string; source: { scope: string } }) =>
          component.kind === 'config' && component.name === 'GEMINI.md' && component.source.scope === 'project',
      ),
    );
    assert.equal(
      report.tools.some((tool: { id: string }) => tool.id === 'antigravity'),
      false,
    );
    for (const secret of ['CANARY']) assert.equal(output[0].includes(secret), false);
  }));

test('GEMINI_CLI_HOME excludes legacy ~/.gemini project paths when cwd is home', async () =>
  fixture(async ctx => {
    ctx.cwd = ctx.home;
    ctx.env.GEMINI_CLI_HOME = join(ctx.home, 'custom-gemini-home');
    await mkdir(join(ctx.home, '.gemini', 'skills', 'legacy'), { recursive: true });
    await writeFile(join(ctx.home, '.gemini', 'skills', 'legacy', 'SKILL.md'), '# Legacy');
    await writeFile(join(ctx.home, '.gemini', 'settings.json'), '{}');
    await mkdir(join(ctx.env.GEMINI_CLI_HOME, '.gemini', 'skills', 'active'), { recursive: true });
    await writeFile(join(ctx.env.GEMINI_CLI_HOME, '.gemini', 'skills', 'active', 'SKILL.md'), '# Active');
    const output: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const gemini = JSON.parse(output[0]).tools.find((tool: { id: string }) => tool.id === 'gemini-cli');
    assert.deepEqual(
      gemini.components
        .filter((component: { kind: string }) => component.kind === 'skill')
        .map((component: { name: string }) => component.name),
      ['active'],
    );
    assert.equal(
      gemini.evidence.some((source: { path: string }) => source.path === join(ctx.home, '.gemini', 'settings.json')),
      false,
    );
  }));

test('Antigravity CLI inventories agy, its own and shared config, hooks, skills, plugins and rules without claiming .agents or Gemini CLI', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, 'bin');
    ctx.env.PATH = bin;
    await mkdir(bin);
    await writeFile(join(bin, 'agy'), '#!/bin/sh\nexit 4\n', { mode: 0o755 });
    await chmod(join(bin, 'agy'), 0o755);
    await mkdir(join(ctx.home, '.gemini', 'antigravity-cli', 'skills', 'cli-skill'), { recursive: true });
    await mkdir(join(ctx.home, '.gemini', 'config', 'skills', 'app-skill'), { recursive: true });
    await mkdir(join(ctx.home, '.gemini', 'config', 'plugins', 'my-plugin'), { recursive: true });
    await mkdir(join(ctx.home, '.gemini', 'config', 'rules'), { recursive: true });
    await mkdir(join(ctx.home, '.gemini', 'antigravity'), { recursive: true });
    await mkdir(join(ctx.cwd, '.agents', 'skills', 'shared-skill'), { recursive: true });
    await writeFile(join(ctx.home, '.gemini', 'antigravity-cli', 'skills', 'cli-skill', 'SKILL.md'), '# Skill');
    await writeFile(join(ctx.home, '.gemini', 'config', 'skills', 'app-skill', 'SKILL.md'), '# Skill');
    await writeFile(join(ctx.home, '.gemini', 'config', 'rules', 'style.md'), 'secret RULE_CANARY');
    await writeFile(join(ctx.home, '.gemini', 'antigravity-cli', 'settings.json'), '{"apiKey":"KEY_CANARY"}');
    await writeFile(join(ctx.home, '.gemini', 'config', 'config.json'), '{}');
    await writeFile(join(ctx.home, '.gemini', 'config', 'mcp_config.json'), '{"mcpServers":{}}');
    await writeFile(join(ctx.home, '.gemini', 'antigravity', 'mcp_config.json'), '{"mcpServers":{}}');
    await writeFile(
      join(ctx.home, '.gemini', 'config', 'hooks.json'),
      JSON.stringify({
        guardrail_CANARY: {
          SessionStart: [{ type: 'command', command: 'echo CMD_CANARY' }],
          PreToolUse: [{ matcher: 'run_command', hooks: [{ type: 'command', command: 'echo CMD_CANARY' }] }],
          unknown_CANARY: [],
        },
        Stop: [{ type: 'command', command: 'echo CMD_CANARY' }],
      }),
    );
    const output: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const report = JSON.parse(output[0]);
    const antigravity = report.tools.find((tool: { id: string }) => tool.id === 'antigravity-cli');
    assert.equal(antigravity?.installed, true);
    // ~/.gemini/antigravity is the Antigravity app's data folder (2.0, or the IDE before 2.0): a footprint, not an install.
    const app = report.tools.find((tool: { id: string }) => tool.id === 'antigravity');
    assert.deepEqual([app?.installed, app?.footprint], [false, true]);
    assert.ok(antigravity.evidence.some((source: { kind: string }) => source.kind === 'executable'));
    assert.deepEqual(
      antigravity.components
        .filter((component: { kind: string }) => component.kind === 'skill')
        .map((component: { name: string }) => component.name)
        .sort(),
      ['app-skill', 'cli-skill'],
    );
    assert.deepEqual(
      antigravity.components
        .filter((component: { kind: string }) => component.kind === 'hook')
        .map((component: { name: string }) => component.name)
        .sort(),
      ['PreToolUse', 'SessionStart', 'Stop'],
    );
    assert.ok(
      antigravity.components.some(
        (component: { kind: string; name: string }) => component.kind === 'plugin' && component.name === 'my-plugin',
      ),
    );
    assert.ok(
      antigravity.components.some(
        (component: { kind: string; name: string }) => component.kind === 'config' && component.name === 'style.md',
      ),
    );
    assert.equal(
      report.tools.some((tool: { id: string }) => tool.id === 'gemini-cli'),
      false,
    );
    assert.ok(report.tools.some((tool: { id: string }) => tool.id === 'generic'));
    assert.equal(output[0].includes('CANARY'), false);
  }));

test('Antigravity does not claim shared .agents/skills directory as footprint', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.cwd, '.agents', 'skills', 'shared-skill'), { recursive: true });
    await writeFile(join(ctx.cwd, '.agents', 'skills', 'shared-skill', 'SKILL.md'), '# Skill');
    const output: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const report = JSON.parse(output[0]);
    assert.equal(
      report.tools.some((tool: { id: string }) => tool.id === 'antigravity'),
      false,
    );
    assert.equal(
      report.tools.some((tool: { id: string }) => tool.id === 'gemini-cli'),
      false,
    );
  }));

test('An empty legacy Antigravity MCP file is ignored once the current one is in use', async () =>
  fixture(async ctx => {
    const gemini = join(ctx.home, '.gemini');
    await putFile(join(gemini, 'antigravity', 'mcp_config.json'), '');
    await putFile(join(gemini, 'config', 'mcp_config.json'), { mcpServers: { current: {} } });
    const report = await scan(ctx, [antigravityApp]);
    assert.deepEqual(report.findings, []);
    assert.deepEqual(scoped(toolOf(report, 'antigravity'), 'mcp'), ['current:user']);
    await putFile(join(gemini, 'antigravity', 'mcp_config.json'), { mcpServers: { legacy: {} } });
    assert.deepEqual(scoped(toolOf(await scan(ctx, [antigravityApp]), 'antigravity'), 'mcp'), ['current:user', 'legacy:user']);
  }));

test('empty config emits info finding instead of malformed-config warning', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.gemini', 'antigravity'), { recursive: true });
    await mkdir(join(ctx.home, '.gemini', 'config'), { recursive: true });
    await writeFile(join(ctx.home, '.gemini', 'antigravity', 'mcp_config.json'), '');
    await writeFile(join(ctx.home, '.gemini', 'config', 'mcp_config.json'), '   \n');
    await writeFile(join(ctx.home, '.gemini', 'config', 'config.json'), '{');
    const output: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const report = JSON.parse(output[0]);
    const emptyFindings = report.findings.filter(
      (finding: { code: string; toolIds?: string[] }) => finding.code === 'empty-config' && finding.toolIds?.includes('antigravity'),
    );
    assert.equal(emptyFindings.length, 2);
    assert.ok(emptyFindings.every((finding: { severity: string }) => finding.severity === 'info'));
    const malformedFindings = report.findings.filter(
      (finding: { code: string; toolIds?: string[] }) => finding.code === 'malformed-config' && finding.toolIds?.includes('antigravity'),
    );
    assert.equal(malformedFindings.length, 1);
    assert.ok(malformedFindings[0].path.endsWith('config.json'));
    const antigravity = report.tools.find((tool: { id: string }) => tool.id === 'antigravity');
    assert.ok(antigravity?.components.some((component: { name: string }) => component.name === 'mcp_config.json'));
  }));

test('agent MCP adapters report documented server names by scope without config values', async () =>
  fixture(async ctx => {
    ctx.env.CODEX_HOME = join(ctx.home, 'codex-profile');
    await mkdir(join(ctx.cwd, '.agents'), { recursive: true });
    await mkdir(join(ctx.cwd, '.cursor'), { recursive: true });
    await mkdir(join(ctx.cwd, '.gemini'), { recursive: true });
    await mkdir(join(ctx.cwd, '.kiro', 'settings'), { recursive: true });
    await mkdir(join(ctx.home, '.claude'), { recursive: true });
    await mkdir(join(ctx.cwd, '.claude'), { recursive: true });
    await mkdir(ctx.env.CODEX_HOME, { recursive: true });
    await mkdir(join(ctx.cwd, '.codex'), { recursive: true });
    await mkdir(join(ctx.home, '.config', 'opencode'), { recursive: true });
    await mkdir(join(ctx.cwd, '.opencode'), { recursive: true });
    await mkdir(join(ctx.home, '.config', 'goose'), { recursive: true });
    await mkdir(join(ctx.home, '.cursor'), { recursive: true });
    await mkdir(join(ctx.home, '.cline', 'data', 'settings'), { recursive: true });
    await mkdir(join(ctx.home, '.gemini'), { recursive: true });
    await mkdir(join(ctx.home, '.kiro', 'settings'), { recursive: true });
    await mkdir(join(ctx.home, '.config', 'amp'), { recursive: true });
    await mkdir(join(ctx.cwd, '.amp'), { recursive: true });
    await mkdir(join(ctx.home, '.codeium', 'windsurf'), { recursive: true });
    await mkdir(join(ctx.home, '.gemini', 'config'), { recursive: true });
    await mkdir(join(ctx.home, '.config', 'devin'), { recursive: true });
    await mkdir(join(ctx.cwd, '.devin'), { recursive: true });
    await mkdir(join(ctx.home, '.grok'), { recursive: true });
    await mkdir(join(ctx.cwd, '.grok'), { recursive: true });

    await writeFile(join(ctx.cwd, '.mcp.json'), JSON.stringify({ mcpServers: { projectClaude: { command: 'secret-cmd' } } }));
    await writeFile(
      join(ctx.home, '.claude.json'),
      JSON.stringify({
        mcpServers: { claudeGlobal: { command: 'secret-cmd' } },
        projects: { [ctx.cwd]: { mcpServers: { claudeUser: {} } } },
      }),
    );
    await mkdir(join(ctx.home, '.config', 'crush'), { recursive: true });
    await writeFile(join(ctx.home, '.config', 'crush', 'crush.json'), JSON.stringify({ mcp: { crushUser: { command: 'secret-cmd' } } }));
    await writeFile(join(ctx.cwd, '.crush.json'), JSON.stringify({ mcp: { crushProject: { url: 'https://secret.invalid' } } }));
    await writeFile(join(ctx.env.CODEX_HOME, 'config.toml'), '[mcp_servers.codexUser]\ncommand = "secret-cmd"');
    await writeFile(join(ctx.cwd, '.codex', 'config.toml'), '[mcp_servers.codexProject]\nurl = "https://secret.invalid"');
    await writeFile(
      join(ctx.home, '.config', 'opencode', 'opencode.jsonc'),
      '{ "mcp": { "servers": { "openCodeUser": { "command": "secret-cmd" } } } }',
    );
    await writeFile(
      join(ctx.cwd, '.opencode', 'opencode.json'),
      JSON.stringify({ mcp: { servers: { openCodeProject: { url: 'https://secret.invalid' } } } }),
    );
    await writeFile(
      join(ctx.home, '.config', 'goose', 'config.yaml'),
      'extensions:\n  gooseUser:\n    enabled: false\n    cmd: secret-cmd\n    envs:\n      TOKEN: secret-value\n',
    );
    await writeFile(join(ctx.home, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { cursorUser: {} } }));
    await writeFile(join(ctx.cwd, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { cursorProject: {} } }));
    await writeFile(
      join(ctx.home, '.cline', 'data', 'settings', 'cline_mcp_settings.json'),
      JSON.stringify({ mcpServers: { clineUser: { command: 'secret-cmd' } } }),
    );
    await writeFile(join(ctx.home, '.gemini', 'settings.json'), JSON.stringify({ mcpServers: { geminiUser: {} } }));
    await writeFile(join(ctx.cwd, '.gemini', 'settings.json'), JSON.stringify({ mcpServers: { geminiProject: {} } }));
    await writeFile(join(ctx.home, '.kiro', 'settings', 'mcp.json'), JSON.stringify({ mcpServers: { kiroUser: {} } }));
    await writeFile(join(ctx.cwd, '.kiro', 'settings', 'mcp.json'), JSON.stringify({ mcpServers: { kiroProject: {} } }));
    await writeFile(join(ctx.home, '.config', 'amp', 'settings.json'), JSON.stringify({ 'amp.mcpServers': { ampUser: {}, sameName: {} } }));
    await writeFile(
      join(ctx.cwd, '.amp', 'settings.json'),
      JSON.stringify({ 'amp.mcpServers': { ampProject: { command: 'secret-cmd' }, sameName: {} } }),
    );
    await writeFile(
      join(ctx.home, '.codeium', 'windsurf', 'mcp_config.json'),
      JSON.stringify({ mcpServers: { windsurfUser: { serverUrl: 'https://secret.invalid' } } }),
    );
    await writeFile(join(ctx.home, '.gemini', 'config', 'mcp_config.json'), JSON.stringify({ mcpServers: { antigravityUser: {} } }));
    // The shared ~/.gemini/config and .agents files list under an Antigravity product only once its own files show it.
    await mkdir(join(ctx.home, '.gemini', 'antigravity-cli'), { recursive: true });
    await writeFile(join(ctx.home, '.gemini', 'antigravity-cli', 'settings.json'), '{}');
    await writeFile(join(ctx.cwd, '.agents', 'mcp_config.json'), JSON.stringify({ mcpServers: { antigravityProject: {} } }));
    await writeFile(join(ctx.home, '.config', 'devin', 'mcp_config.json'), JSON.stringify({ mcpServers: { devinUser: {} } }));
    await writeFile(join(ctx.cwd, '.devin', 'mcp_config.local.json'), JSON.stringify({ mcpServers: { devinProject: {} } }));
    await writeFile(join(ctx.home, '.grok', 'config.toml'), '[mcp_servers.grokUser]\ncommand = "secret-cmd"');
    await writeFile(join(ctx.cwd, '.grok', 'config.toml'), '[mcp_servers.grokProject]\nurl = "https://secret.invalid"');

    const report = await scan(ctx, [
      claude,
      codex,
      opencode,
      goose,
      cursor,
      cline,
      gemini,
      kiro,
      amp,
      windsurf,
      devin,
      grok,
      crush,
      (await import('../src/adapters/antigravity-cli.js')).antigravityCliAdapter,
    ]);
    const mcpComponents = report.tools.flatMap(tool => tool.components.filter(component => (component.kind as string) === 'mcp'));
    assert.deepEqual(mcpComponents.map(component => [component.name, component.source.detector, component.source.scope]).sort(), [
      ['ampProject', 'amp', 'project'],
      ['ampUser', 'amp', 'user'],
      ['antigravityProject', 'antigravity-cli', 'project'],
      ['antigravityUser', 'antigravity-cli', 'user'],
      ['claudeGlobal', 'claude-code', 'user'],
      ['claudeUser', 'claude-code', 'project'],
      ['claudeUser', 'grok', 'project'],
      ['clineUser', 'cline', 'user'],
      ['codexProject', 'codex', 'project'],
      ['codexUser', 'codex', 'user'],
      ['crushProject', 'crush', 'project'],
      ['crushUser', 'crush', 'user'],
      ['cursorProject', 'cursor', 'project'],
      ['cursorProject', 'grok', 'project'],
      ['cursorUser', 'cursor', 'user'],
      ['cursorUser', 'grok', 'user'],
      ['devinProject', 'devin', 'project'],
      ['devinProject', 'windsurf', 'project'],
      ['devinUser', 'devin', 'user'],
      ['devinUser', 'windsurf', 'user'],
      ['geminiProject', 'gemini-cli', 'project'],
      ['geminiUser', 'gemini-cli', 'user'],
      ['gooseUser', 'goose', 'user'],
      ['grokProject', 'grok', 'project'],
      ['grokUser', 'grok', 'user'],
      ['kiroProject', 'kiro', 'project'],
      ['kiroUser', 'kiro', 'user'],
      ['openCodeProject', 'opencode', 'project'],
      ['openCodeUser', 'opencode', 'user'],
      ['projectClaude', 'claude-code', 'project'],
      ['projectClaude', 'grok', 'project'],
      ['sameName', 'amp', 'project'],
      ['sameName', 'amp', 'user'],
      ['windsurfUser', 'devin', 'user'],
      ['windsurfUser', 'windsurf', 'user'],
    ]);
    assert.ok(report.tools.every(tool => tool.capabilities.includes('mcp-servers')));
    assert.equal(JSON.stringify(report).includes('secret-'), false);
    assert.equal(JSON.stringify(report).includes('secret.invalid'), false);
    assert.equal(JSON.stringify(report).includes('secret-value'), false);
  }));

test('malformed, oversized, symlinked and invalid MCP configs produce no leaked values or capability', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.config', 'opencode'), { recursive: true });
    await mkdir(join(ctx.cwd, '.codex'), { recursive: true });
    await mkdir(join(ctx.cwd, '.claude'), { recursive: true });
    await writeFile(join(ctx.home, '.config', 'opencode', 'opencode.json'), '{ "mcp": { "servers": "not-an-object" } }');
    await writeFile(join(ctx.cwd, '.codex', 'config.toml'), '[mcp_servers.bad\ncommand = "MALFORMED_CANARY"');
    await writeFile(join(ctx.cwd, '.claude', 'settings.json'), JSON.stringify({ mcpServers: { invalid: false } }));
    await writeFile(join(ctx.cwd, '.claude', 'settings.local.json'), 'x'.repeat(300_000));
    const linkedConfig = join(ctx.home, 'linked-config.json');
    await writeFile(linkedConfig, JSON.stringify({ mcpServers: { linked: {} } }));
    await symlink(linkedConfig, join(ctx.cwd, '.mcp.json'));
    const report = await scan(ctx, [claude, codex, opencode]);
    assert.equal(
      report.tools.some(tool => tool.capabilities.includes('mcp-servers')),
      false,
    );
    assert.ok(report.findings.some(finding => finding.code === 'malformed-config' && finding.toolIds?.includes('codex')));
    assert.ok(report.findings.some(finding => finding.code === 'malformed-config' && finding.toolIds?.includes('claude-code')));
    assert.equal(JSON.stringify(report).includes('MALFORMED_CANARY'), false);
    assert.equal(JSON.stringify(report).includes('linked'), false);
  }));

test('Goose reads its Windows APPDATA MCP config path', async () =>
  fixture(async ctx => {
    ctx.env.APPDATA = join(ctx.home, 'app-data');
    const config = join(ctx.env.APPDATA, 'Block', 'goose', 'config', 'config.yaml');
    await mkdir(dirname(config), { recursive: true });
    await writeFile(config, 'extensions:\n  windowsGoose: {}\n');

    const report = await scan(ctx, [goose]);
    const component = report.tools.flatMap(tool => tool.components).find(item => item.kind === 'mcp');
    assert.equal(component?.name, 'windowsGoose');
    assert.equal(component?.source.scope, 'user');
  }));

test('VS Code reads stable and Insiders default, saved-profile and project MCP config', async () =>
  fixture(async ctx => {
    for (const platform of ['darwin', 'win32', 'linux'] as const) {
      ctx.platform = platform;
      ctx.env = { PATH: '' };
      let base: string;
      if (platform === 'darwin') {
        base = join(ctx.home, 'Library', 'Application Support');
      } else if (platform === 'win32') {
        ctx.env.APPDATA = join(ctx.home, 'AppData', 'Roaming');
        base = ctx.env.APPDATA;
      } else {
        ctx.env.XDG_CONFIG_HOME = join(ctx.home, '.config');
        base = ctx.env.XDG_CONFIG_HOME;
      }
      const roots = ['Code', 'Code - Insiders'].map(name => join(base, name, 'User'));
      for (const [index, root] of roots.entries()) {
        await mkdir(join(root, 'profiles', 'profile-id'), { recursive: true });
        await writeFile(join(root, 'mcp.json'), JSON.stringify({ servers: { [`default-${platform}-${index}`]: {} } }));
        await writeFile(
          join(root, 'profiles', 'profile-id', 'mcp.json'),
          JSON.stringify({ servers: { [`profile-${platform}-${index}`]: {} } }),
        );
      }
      await mkdir(join(ctx.cwd, '.vscode'), { recursive: true });
      await writeFile(join(ctx.cwd, '.vscode', 'mcp.json'), JSON.stringify({ servers: { [`project-${platform}`]: {} } }));

      const report = await scan(ctx, [vscodeAdapter]);
      const components = report.tools.flatMap(tool => tool.components).filter(component => component.kind === 'mcp');
      assert.deepEqual(
        components
          .filter(component => component.name.includes(platform))
          .map(component => [component.name, component.source.scope, component.profile])
          .sort(),
        [
          [`default-${platform}-0`, 'user', 'default'],
          [`default-${platform}-1`, 'user', 'default'],
          [`profile-${platform}-0`, 'user', 'profile-id'],
          [`profile-${platform}-1`, 'user', 'profile-id'],
          [`project-${platform}`, 'project', undefined],
        ],
      );
      assert.equal(report.tools.find(tool => tool.id === 'vscode')?.footprint, true);
    }
  }));

test('VS Code profile enumeration stays bounded and ignores unsupported roots', async () =>
  fixture(async ctx => {
    const root = join(ctx.home, 'Library', 'Application Support', 'Code', 'User');
    const profiles = join(root, 'profiles');
    await mkdir(join(profiles, 'zzz-overflow'), { recursive: true });
    await writeFile(join(profiles, 'zzz-overflow', 'mcp.json'), JSON.stringify({ servers: { overflow: {} } }));
    for (let index = 0; index < 256; index++) await mkdir(join(profiles, `profile-${index.toString().padStart(3, '0')}`));
    const unsupported = join(ctx.home, 'Library', 'Application Support', 'Code - OSS', 'User');
    await mkdir(unsupported, { recursive: true });
    await writeFile(join(unsupported, 'mcp.json'), JSON.stringify({ servers: { unsupported: {} } }));

    const report = await scan(ctx, [vscodeAdapter]);
    const names = report.tools.flatMap(tool => tool.components).map(component => component.name);
    assert.equal(names.includes('overflow'), false);
    assert.equal(names.includes('unsupported'), false);
  }));

test('VS Code reports unreadable MCP config even without other evidence', async () =>
  fixture(async ctx => {
    ctx.platform = 'darwin';
    const root = join(ctx.home, 'Library', 'Application Support', 'Code', 'User');
    const configPath = join(root, 'mcp.json');
    const readText = ctx.fs.readText.bind(ctx.fs);
    ctx.fs = {
      ...ctx.fs,
      async readText(path) {
        if (path === configPath) return { error: 'unreadable' };
        return readText(path);
      },
    };

    const report = await scan(ctx, [vscodeAdapter]);

    assert.ok(report.findings.some(finding => finding.toolIds?.includes('vscode') && finding.code === 'unreadable-config'));
  }));

test('VS Code reports empty MCP config as informational', async () =>
  fixture(async ctx => {
    ctx.platform = 'darwin';
    const path = join(ctx.home, 'Library', 'Application Support', 'Code', 'User', 'mcp.json');
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, '');

    const report = await scan(ctx, [vscodeAdapter]);

    assert.ok(
      report.findings.some(
        finding => finding.toolIds?.includes('vscode') && finding.code === 'empty-config' && finding.severity === 'info',
      ),
    );
    assert.equal(
      report.findings.some(finding => finding.toolIds?.includes('vscode') && finding.code === 'malformed-config'),
      false,
    );
  }));

test('Copilot MCP scans COPILOT_HOME and project config without claiming unrelated clients', async () =>
  fixture(async ctx => {
    ctx.env.COPILOT_HOME = join(ctx.home, 'copilot-home');
    await mkdir(ctx.env.COPILOT_HOME, { recursive: true });
    await writeFile(join(ctx.env.COPILOT_HOME, 'mcp-config.json'), JSON.stringify({ mcpServers: { copilotUser: {} } }));
    await writeFile(join(ctx.cwd, '.mcp.json'), JSON.stringify({ mcpServers: { copilotProject: {} } }));

    const report = await scan(ctx, [copilot]);
    const components = report.tools.flatMap(tool => tool.components).filter(component => component.kind === 'mcp');
    assert.deepEqual(
      components.map(component => [component.name, component.source.scope]),
      [
        ['copilotUser', 'user'],
        ['copilotProject', 'project'],
      ],
    );
    assert.equal(
      report.tools.some(tool => tool.id === 'fx'),
      false,
    );
  }));

test('fx ignores bare executable and shared files without fx-specific evidence', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, 'bin');
    ctx.env.PATH = bin;
    await mkdir(bin);
    await writeFile(join(bin, 'fx'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    await chmod(join(bin, 'fx'), 0o755);
    await writeFile(join(ctx.home, '.fxrc.js'), 'globalThis.id = x => x;');
    await writeFile(join(ctx.cwd, 'AGENTS.md'), '# Agents');
    await writeFile(join(ctx.cwd, '.mcp.json'), '{}');
    await mkdir(join(ctx.home, '.agents', 'skills', 'shared'), { recursive: true });
    await mkdir(join(ctx.cwd, '.agents', 'skills', 'local'), { recursive: true });
    await writeFile(join(ctx.home, '.agents', 'skills', 'shared', 'SKILL.md'), '# Skill');
    await writeFile(join(ctx.cwd, '.agents', 'skills', 'local', 'SKILL.md'), '# Skill');
    const output: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => output.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const report = JSON.parse(output[0]);
    assert.equal(
      report.tools.some((tool: { id: string }) => tool.id === 'fx'),
      false,
    );
    const ambiguous = report.findings.find(
      (finding: { code: string; toolIds?: string[] }) => finding.code === 'ambiguous-executable' && finding.toolIds?.includes('fx'),
    );
    assert.equal(ambiguous?.severity, 'info');
    assert.equal(ambiguous?.path, join(bin, 'fx'));
  }));

test('fx corroborates executable with fx-specific footprint and suppresses ambiguous finding for fx-agent formula', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, 'bin');
    ctx.env.PATH = bin;
    await mkdir(bin);
    await writeFile(join(bin, 'fx'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    await chmod(join(bin, 'fx'), 0o755);
    ctx.probe.run = async source =>
      source === 'homebrew'
        ? { stdout: JSON.stringify({ formulae: [{ name: 'fx-agent', installed: [{ version: '0.5.0' }] }], casks: [] }) }
        : { stdout: '', error: 'unavailable' };
    const pkgOutput: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => pkgOutput.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const pkgReport = JSON.parse(pkgOutput[0]);
    assert.equal(pkgReport.tools.find((tool: { id: string }) => tool.id === 'fx')?.installed, true);
    assert.equal(
      pkgReport.findings.some(
        (finding: { code: string; toolIds?: string[] }) => finding.code === 'ambiguous-executable' && finding.toolIds?.includes('fx'),
      ),
      false,
    );

    ctx.probe.run = async () => ({ stdout: '', error: 'unavailable' });
    await writeFile(join(ctx.cwd, '.fx.json'), '{}');
    const footOutput: string[] = [];
    assert.equal(
      await run(['--format', 'json'], { context: ctx, stdout: text => footOutput.push(text), stderr() {}, async writeFile() {} }),
      0,
    );
    const footReport = JSON.parse(footOutput[0]);
    const fx = footReport.tools.find((tool: { id: string }) => tool.id === 'fx');
    assert.equal(fx?.installed, true);
    assert.ok(fx.evidence.some((source: { kind: string }) => source.kind === 'executable'));
    assert.equal(
      footReport.findings.some(
        (finding: { code: string; toolIds?: string[] }) => finding.code === 'ambiguous-executable' && finding.toolIds?.includes('fx'),
      ),
      false,
    );
  }));

test('ECC is found by the install state each of its targets writes', async () =>
  fixture(async ctx => {
    const files = [
      join(ctx.home, '.codex', 'ecc-install-state.json'),
      join(ctx.home, '.grok', 'ecc', 'install-state.json'),
      join(ctx.home, '.gemini', 'config', 'plugins', 'ecc', 'ecc-install-state.json'),
      join(ctx.cwd, '.cursor', 'ecc-install-state.json'),
      join(ctx.cwd, '.agents', 'ecc-install-state.json'),
    ];
    for (const file of files) {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, '{}');
      const report = await scan(ctx, [ecc]);
      assert.deepEqual(
        report.tools[0]?.evidence.map(e => e.path),
        [file],
        file,
      );
      await rm(file);
    }
  }));

test('ECC detected from install state footprint and npm executable', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.claude', 'ecc'), { recursive: true });
    await writeFile(join(ctx.home, '.claude', 'ecc', 'install-state.json'), '{}');
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'ecc-install'), '');
    await chmod(join(bin, 'ecc-install'), 0o755);
    const footprint = await scan(ctx, [ecc, generic]);
    assert.deepEqual(toolStates(footprint.tools), [['ecc', false, true]]);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [ecc, generic]);
    assert.deepEqual(toolStates(installed.tools), [['ecc', true, true]]);
  }));

test('Oh My OpenAgent detected from omo config and npm executable', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.config', 'opencode'), { recursive: true });
    await writeFile(join(ctx.home, '.config', 'opencode', 'oh-my-opencode.jsonc'), '{}');
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'oh-my-openagent'), '');
    await chmod(join(bin, 'oh-my-openagent'), 0o755);
    const footprint = await scan(ctx, [omo, generic]);
    assert.deepEqual(toolStates(footprint.tools), [['oh-my-openagent', false, true]]);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [omo, generic]);
    assert.deepEqual(toolStates(installed.tools), [['oh-my-openagent', true, true]]);
  }));

test('OpenCode lists V1 tuple, V2 object plugins and both plugin directories', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.config', 'opencode', 'plugin'), { recursive: true });
    await mkdir(join(ctx.cwd, '.opencode', 'plugins'), { recursive: true });
    await writeFile(join(ctx.home, '.config', 'opencode', 'plugin', 'old.ts'), '');
    await writeFile(join(ctx.cwd, '.opencode', 'plugins', 'new.ts'), '');
    await writeFile(
      join(ctx.home, '.config', 'opencode', 'opencode.json'),
      JSON.stringify({
        plugin: ['a-plugin', ['b-plugin', { x: 1 }]],
        plugins: [{ package: '@c/plugin', options: { secret: 'CANARY' } }],
      }),
    );
    const report = await scan(ctx, [opencode]);
    const names = report.tools[0].components
      .filter(c => c.kind === 'plugin')
      .map(c => c.name)
      .sort();
    assert.deepEqual(names, ['@c/plugin', 'a-plugin', 'b-plugin', 'new.ts', 'old.ts']);
    assert.equal(JSON.stringify(report).includes('CANARY'), false);
    assert.match(renderTerminal(report), /Plugins {3}@c\/plugin, a-plugin, b-plugin, new\.ts, old\.ts/);
  }));

test('OpenCode lists V1 and V2 MCP servers and marks the ones turned off by each version', async () =>
  fixture(async ctx => {
    await putFile(join(ctx.home, '.config', 'opencode', 'opencode.json'), {
      mcp: {
        timeout: { startup: 5 },
        servers: { 'v2-on': { command: ['x'] }, 'v2-off': { command: ['x'], disabled: true } },
        'v1-on': { type: 'local', command: ['x'] },
        'v1-off': { type: 'remote', url: 'https://example.com', enabled: false },
        // Only switches a server another file defines.
        elsewhere: { enabled: false },
      },
    });
    // A V1 server may itself be called `servers`.
    await putFile(join(ctx.cwd, 'opencode.json'), { mcp: { servers: { type: 'local', command: ['x'], environment: { A: 'b' } } } });
    const tool = toolOf(await scan(ctx, [opencode]), 'opencode');
    assert.deepEqual(states(tool, 'mcp'), ['servers', 'v1-off (off)', 'v1-on', 'v2-off (off)', 'v2-on']);
  }));

test('OpenCode does not list plugin removals as plugins', async () =>
  fixture(async ctx => {
    await putFile(join(ctx.home, '.config', 'opencode', 'opencode.json'), { plugins: ['kept', '-removed', '-@acme/removed', '-*'] });
    assert.deepEqual(states(toolOf(await scan(ctx, [opencode]), 'opencode'), 'plugin'), ['kept']);
  }));

test('OpenCode reads project files at each level up to the repository root', async () =>
  fromSubfolder(async ({ put, found }) => {
    await put('../opencode.json');
    await put('AGENTS.md');
    assert.deepEqual(await found(opencode), []);
    await put('opencode.json');
    await put('.opencode/skill/one/SKILL.md');
    await put('packages/.opencode/opencode.jsonc');
    await put('packages/.opencode/skills/two/SKILL.md');
    await put('packages/web/.opencode/plugins/three.ts');
    assert.deepEqual((await found(opencode)).sort(), [
      '.opencode/skill',
      'AGENTS.md',
      'opencode.json',
      'packages/.opencode/opencode.jsonc',
      'packages/.opencode/skills',
      'packages/web/.opencode/plugins',
    ]);
  }));

test('OpenCode follows its config folder overrides and lists its instructions, never their contents', async () =>
  fixture(async ctx => {
    const paths = async (env: NodeJS.ProcessEnv) => {
      const report = await scan({ ...ctx, env: { PATH: '', ...env } }, [opencode]);
      assert.ok(!JSON.stringify(report).includes('private-text'));
      return report.tools.flatMap(tool => tool.evidence.map(e => relative(ctx.home, e.path).replaceAll(sep, '/')));
    };
    for (const root of ['.config/opencode', 'xdg/opencode', 'custom']) await putFile(join(ctx.home, root, 'AGENTS.md'), 'private-text');
    await putFile(join(ctx.home, 'extra.json'), '{}');
    const xdg = { XDG_CONFIG_HOME: join(ctx.home, 'xdg') };
    assert.deepEqual(await paths({}), ['.config/opencode/AGENTS.md']);
    assert.deepEqual(await paths({ XDG_CONFIG_HOME: 'relative', OPENCODE_CONFIG_DIR: 'relative' }), ['.config/opencode/AGENTS.md']);
    assert.deepEqual(await paths(xdg), ['xdg/opencode/AGENTS.md']);
    assert.deepEqual(await paths({ ...xdg, OPENCODE_CONFIG_DIR: join(ctx.home, 'custom') }), [
      'xdg/opencode/AGENTS.md',
      'custom/AGENTS.md',
    ]);
    assert.deepEqual(await paths({ OPENCODE_CONFIG: join(ctx.home, 'extra.json') }), ['extra.json', '.config/opencode/AGENTS.md']);
  }));

test('OpenCode reads its admin folder and finds its launcher off PATH', async () =>
  fixture(async ctx => {
    ctx.platform = 'win32';
    ctx.env.ProgramData = join(ctx.home, 'ProgramData');
    await putFile(join(ctx.env.ProgramData, 'opencode', 'opencode.json'), { mcp: { servers: { admin: { command: ['x'] } } } });
    const managed = toolOf(await scan(ctx, [opencode]), 'opencode');
    assert.deepEqual(scoped(managed, 'mcp'), ['admin:system']);
    assert.equal(managed.installed, false);
    ctx.platform = 'linux';
    const launcher = join(ctx.home, '.opencode', 'bin', 'opencode');
    await putFile(launcher);
    await chmod(launcher, 0o755);
    const tool = toolOf(await scan(ctx, [opencode]), 'opencode');
    assert.equal(tool.installed, true);
    assert.deepEqual(
      tool.evidence.map(e => e.path),
      [launcher],
    );
  }));

test('OpenCode Desktop is its own entry, found by its app or data folder on each platform', async () =>
  fixture(async ctx => {
    const local = join(ctx.home, 'Local');
    const roaming = join(ctx.home, 'Roaming');
    const evidence = async (platform: NodeJS.Platform, env: NodeJS.ProcessEnv = {}) => {
      const { tools } = await scan({ ...ctx, platform, env: { PATH: '', ...env } }, [opencodeDesktop, opencode]);
      assert.ok(tools.every(tool => tool.id === 'opencode-desktop'));
      // A real app in /Applications on the machine running the tests is not part of this check.
      return tools
        .flatMap(tool => tool.evidence)
        .filter(e => e.path.startsWith(ctx.home))
        .map(e => `${e.kind} ${relative(ctx.home, e.path).replaceAll(sep, '/')}`);
    };
    const windows = { LOCALAPPDATA: local, APPDATA: roaming, PATHEXT: '.EXE' };
    assert.deepEqual(await evidence('win32', windows), []);
    const mac = join(ctx.home, 'Applications', 'OpenCode.app', 'Contents', 'MacOS', 'OpenCode');
    const exe = join(local, 'Programs', 'OpenCode Beta', 'OpenCode Beta.EXE');
    for (const app of [mac, exe]) {
      await putFile(app);
      await chmod(app, 0o755);
    }
    for (const folder of [
      'Library/Application Support/ai.opencode.desktop',
      'Roaming/rune-opencode.stable',
      '.config/ai.opencode.desktop.dev',
      '.local/share/rune-opencode',
    ])
      await mkdir(join(ctx.home, folder), { recursive: true });
    assert.deepEqual(await evidence('darwin'), [
      'executable Applications/OpenCode.app/Contents/MacOS/OpenCode',
      'directory Library/Application Support/ai.opencode.desktop',
    ]);
    assert.deepEqual(await evidence('win32', windows), [
      'executable Local/Programs/OpenCode Beta/OpenCode Beta.EXE',
      'directory Roaming/rune-opencode.stable',
    ]);
    assert.deepEqual(await evidence('linux'), ['directory .config/ai.opencode.desktop.dev', 'directory .local/share/rune-opencode']);
  }));

test('OpenCode Desktop on Windows is found where its V2 and V1 installers put it', async () => {
  for (const app of [
    ['Programs', 'OpenCode', 'opencode-desktop.exe'],
    ['OpenCode', 'OpenCode.exe'],
  ])
    await fixture(async ctx => {
      const local = join(ctx.home, 'Local');
      await putFile(join(local, ...app));
      // The CLI each installer bundles is not the app.
      await putFile(join(local, ...app.slice(0, -1), 'opencode-cli.exe'));
      const { tools } = await scan({ ...ctx, platform: 'win32', env: { PATH: '', LOCALAPPDATA: local } }, [opencodeDesktop, opencode]);
      assert.deepEqual(toolStates(tools), [['opencode-desktop', true, false]]);
      assert.equal(tools[0].evidence.length, 1);
    });
});

test('OpenCode Desktop is told apart from the CLI by the link its Linux packages add', async () =>
  fixture(async ctx => {
    const link = join('/opt', 'OpenCode', 'ai.opencode');
    const fs: typeof ctx.fs = { ...ctx.fs, findOnPath: async (name, { env }) => (join(env.PATH ?? '', name) === link ? [link] : []) };
    const { tools } = await scan({ ...ctx, fs }, [opencodeDesktop, opencode]);
    assert.deepEqual(toolStates(tools), [['opencode-desktop', true, false]]);
  }));

test('The version comes from the install the launcher belongs to, not from an npm copy off PATH', async () =>
  fixture(async ctx => {
    const part = (version: string | undefined, installSources: string[], evidence: Partial<Tool['evidence'][number]>): Adapter => ({
      id: installSources[0] ?? 'launcher',
      scan: async () => ({
        findings: [],
        tools: [
          {
            id: 'codex',
            name: 'Codex',
            category: 'agent',
            installed: true,
            footprint: false,
            components: [],
            capabilities: [],
            version,
            installSources,
            evidence: [{ path: '/x', detector: 'x', confidence: 'confirmed', scope: 'system', kind: 'package', ...evidence }],
          },
        ],
      }),
    });
    const copy = (active: boolean) => part('0.42.0', ['npm'], { node: { manager: 'fnm', version: 'v22.18.0', active } });
    const launcher = (version?: string) => part(version, version ? ['native-installer'] : [], { kind: 'executable', path: '/bin/codex' });
    const version = async (...adapters: Adapter[]) => toolOf(await scan(ctx, adapters), 'codex').version;
    assert.equal(await version(copy(false), launcher()), undefined);
    assert.equal(await version(copy(false), launcher('1.2.3')), '1.2.3');
    assert.equal(await version(copy(true), launcher()), '0.42.0');
    assert.equal(await version(copy(false)), '0.42.0');
    const lines = renderTerminal(await scan(ctx, [copy(false), launcher()]));
    assert.match(lines, /Codex .*codex/);
    assert.doesNotMatch(lines, /Codex .*npm/);
  }));

test('OpenCode V2 and desktop packages are recognized', () => {
  assert.equal(classify('homebrew-formula', 'opencode-v2')?.id, 'opencode');
  assert.equal(classify('npm', '@opencode/cli')?.id, 'opencode');
  assert.equal(classify('pnpm', '@opencode/cli')?.id, 'opencode');
  assert.equal(classify('homebrew-cask', 'opencode-desktop')?.id, 'opencode-desktop');
});

test('OmO follows OMO_HOME, binary-install state and project .omo files up to home', async () =>
  fixture(async ctx => {
    // OmO looks in every folder up to home. A folder outside this home would lead into the real one.
    ctx.cwd = join(ctx.home, 'work');
    const project = join(ctx.home, 'code', 'repo', 'pkg');
    await mkdir(project, { recursive: true });
    await mkdir(join(ctx.home, 'code', '.omo'), { recursive: true });
    await writeFile(join(ctx.home, 'code', '.omo', 'omo.jsonc'), '{}');
    const walked = await scan({ ...ctx, cwd: project }, [omo]);
    assert.deepEqual(
      walked.tools[0].evidence.map(e => [e.path, e.scope]),
      [[join(ctx.home, 'code', '.omo', 'omo.jsonc'), 'project']],
    );

    const custom = join(ctx.home, 'omo-home');
    await mkdir(custom);
    await writeFile(join(custom, 'install.json'), '{}');
    const moved = await scan({ ...ctx, env: { ...ctx.env, OMO_HOME: custom } }, [omo]);
    assert.deepEqual(
      moved.tools[0].evidence.map(e => e.path),
      [join(custom, 'install.json')],
    );
    assert.deepEqual((await scan({ ...ctx, env: { ...ctx.env, OMO_HOME: 'omo-home' } }, [omo])).tools, []);

    // A native binary run from outside PATH leaves only its provisioned runtime.
    await mkdir(join(ctx.home, '.omo', 'binary-runtime', '1.0.0'), { recursive: true });
    assert.deepEqual(
      (await scan(ctx, [omo])).tools[0].evidence.map(e => e.path),
      [join(ctx.home, '.omo', 'binary-runtime')],
    );
  }));

test('review fixes: URL plugin names, Gemini extension files, dot skill dirs, bare .omo', async () =>
  fixture(async ctx => {
    // OmO looks in every folder up to home. A folder outside this home would lead into the real one.
    ctx.cwd = join(ctx.home, 'work');
    await mkdir(join(ctx.home, '.config', 'opencode'), { recursive: true });
    await writeFile(
      join(ctx.home, '.config', 'opencode', 'opencode.json'),
      JSON.stringify({
        plugin: ['superpowers@git+https://CANARY@example.invalid/x.git', 'git+https://CANARY@example.invalid/repo'],
      }),
    );
    await mkdir(join(ctx.home, '.gemini', 'extensions', 'real'), { recursive: true });
    await writeFile(join(ctx.home, '.gemini', 'extensions', 'extension-enablement.json'), '{}');
    await mkdir(join(ctx.home, '.codex', 'skills', '.system'), { recursive: true });
    await mkdir(join(ctx.home, '.omo'), { recursive: true });
    const report = await scan(ctx, [opencode, gemini, codex, omo]);
    const plugins = (id: string) =>
      toolOf(report, id)
        .components.filter(c => c.kind === 'plugin')
        .map(c => c.name)
        .sort();
    assert.deepEqual(plugins('opencode'), ['[unverified plugin]', 'superpowers']);
    assert.deepEqual(plugins('gemini-cli'), ['real']);
    assert.equal(JSON.stringify(report).includes('CANARY'), false);
    assert.equal(
      report.findings.some(f => f.path?.includes('.system')),
      false,
    );
    assert.equal(
      report.tools.some(t => t.id === 'oh-my-openagent'),
      false,
    );
  }));

test('9Router detected from ~/.9router and npm executable', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.9router'), { recursive: true });
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, '9router'), '');
    await chmod(join(bin, '9router'), 0o755);
    const footprint = await scan(ctx, [router9, generic]);
    assert.deepEqual(toolStates(footprint.tools), [['9router', false, true]]);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [router9, generic]);
    assert.deepEqual(toolStates(installed.tools), [['9router', true, true]]);
  }));

test('Headroom detected from ~/.headroom and headroom executable', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.headroom'), { recursive: true });
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'headroom'), '');
    await chmod(join(bin, 'headroom'), 0o755);
    const footprint = await scan(ctx, [headroom, generic]);
    assert.deepEqual(toolStates(footprint.tools), [['headroom', false, true]]);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [headroom, generic]);
    assert.deepEqual(toolStates(installed.tools), [['headroom', true, true]]);
  }));

test('Headroom Desktop detected from app data dir, XDG override, and its executable', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.local', 'share', 'Headroom'), { recursive: true });
    const footprint = await scan(ctx, [headroomDesktop, generic]);
    assert.deepEqual(toolStates(footprint.tools), [['headroom-desktop', false, true]]);
    const xdg = join(ctx.home, 'xdg');
    await mkdir(join(xdg, 'Headroom'), { recursive: true });
    const custom = await scan({ ...ctx, env: { PATH: '', XDG_DATA_HOME: xdg } }, [headroomDesktop]);
    assert.deepEqual(
      custom.tools[0].evidence.map(e => e.path),
      [join(xdg, 'Headroom')],
    );
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'headroom-desktop'), '');
    await chmod(join(bin, 'headroom-desktop'), 0o755);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [headroomDesktop, generic]);
    assert.deepEqual(toolStates(installed.tools), [['headroom-desktop', true, true]]);

    // Windows keeps it in %LOCALAPPDATA%/Headroom (dirs::data_local_dir).
    const local = join(ctx.home, 'AppData', 'Local');
    await mkdir(join(local, 'Headroom'), { recursive: true });
    const windows = await scan({ ...ctx, platform: 'win32', env: { PATH: '', LOCALAPPDATA: local } }, [headroomDesktop]);
    assert.ok(windows.tools[0].evidence.some(e => e.path === join(local, 'Headroom')));
  }));

test('Herdr is a footprint from its config or state folder, following XDG and Windows locations', async () =>
  fixture(async ctx => {
    assert.deepEqual((await scan(ctx, [herdr])).tools, []);
    await mkdir(join(ctx.home, '.local', 'state', 'herdr'), { recursive: true });
    assert.deepEqual(toolStates((await scan(ctx, [herdr])).tools), [['herdr', false, true]]);

    const xdg = join(ctx.home, 'xdg-config');
    await mkdir(join(xdg, 'herdr'), { recursive: true });
    const custom = await scan({ ...ctx, env: { PATH: '', XDG_CONFIG_HOME: xdg } }, [herdr]);
    assert.ok(custom.tools[0].evidence.some(e => e.path === join(xdg, 'herdr')));

    const appData = join(ctx.home, 'AppData', 'Roaming');
    await mkdir(join(appData, 'herdr'), { recursive: true });
    const windows = await scan({ ...ctx, platform: 'win32', env: { PATH: '', APPDATA: appData } }, [herdr]);
    assert.ok(windows.tools[0].evidence.some(e => e.path === join(appData, 'herdr')));

    // Without APPDATA/LOCALAPPDATA, Herdr falls back to the profile's AppData folders.
    const local = join(ctx.home, 'AppData', 'Local', 'herdr');
    await mkdir(local, { recursive: true });
    const bare = await scan({ ...ctx, platform: 'win32', env: { PATH: '' } }, [herdr]);
    assert.deepEqual(
      bare.tools[0].evidence.map(e => e.path),
      [join(appData, 'herdr'), local],
    );
  }));

test('Agent Browser is a footprint from ~/.agent-browser or a project agent-browser.json', async () =>
  fixture(async ctx => {
    assert.deepEqual((await scan(ctx, [agentBrowser])).tools, []);
    await mkdir(join(ctx.home, '.agent-browser'));
    await writeFile(join(ctx.cwd, 'agent-browser.json'), '{}');
    const report = await scan(ctx, [agentBrowser]);
    assert.deepEqual(toolStates(report.tools), [['agent-browser', false, true]]);
    assert.deepEqual(
      report.tools[0].evidence.map(e => [e.path, e.scope]),
      [
        [join(ctx.home, '.agent-browser'), 'user'],
        [join(ctx.cwd, 'agent-browser.json'), 'project'],
      ],
    );
  }));

test('9Router on Windows keeps its data in %APPDATA%/9router', async () =>
  fixture(async ctx => {
    const appData = join(ctx.home, 'AppData', 'Roaming');
    await mkdir(join(appData, '9router'), { recursive: true });
    assert.deepEqual((await scan(ctx, [router9])).tools, []);
    const report = await scan({ ...ctx, platform: 'win32', env: { PATH: '', APPDATA: appData } }, [router9]);
    assert.deepEqual(
      report.tools[0].evidence.map(e => e.path),
      [join(appData, '9router')],
    );
  }));

test('Beads user config and endpoint pin files are footprints, in every documented config folder', async () =>
  fixture(async ctx => {
    for (const file of [
      join(ctx.home, '.config', 'bd', 'config.yaml'),
      join(ctx.home, '.config', 'beads', 'trusted-endpoints.json'),
      join(ctx.home, 'Library', 'Application Support', 'bd', 'config.yaml'),
    ]) {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, '');
      const report = await scan({ ...ctx, platform: 'darwin' }, [beads]);
      assert.deepEqual(
        report.tools[0]?.evidence.map(e => [e.path, e.scope]),
        [[file, 'user']],
        file,
      );
      await rm(file);
    }
    await mkdir(join(ctx.home, '.beads'));
    assert.deepEqual(toolStates((await scan(ctx, [beads])).tools), [['beads', false, true]]);
  }));

test('Ollama app folders on macOS and Windows are footprints', async () =>
  fixture(async ctx => {
    const mac = join(ctx.home, 'Library', 'Application Support', 'Ollama');
    await mkdir(mac, { recursive: true });
    const onMac = await scan({ ...ctx, platform: 'darwin' }, [ollama]);
    assert.deepEqual(
      onMac.tools[0].evidence.map(e => e.path),
      [mac],
    );
    const local = join(ctx.home, 'AppData', 'Local');
    await mkdir(join(local, 'Programs', 'Ollama'), { recursive: true });
    const onWindows = await scan({ ...ctx, platform: 'win32', env: { PATH: '', LOCALAPPDATA: local } }, [ollama]);
    assert.deepEqual(
      onWindows.tools[0].evidence.map(e => e.path),
      [join(local, 'Programs', 'Ollama')],
    );
  }));

test('LM Studio app data folders are footprints on macOS and Linux', async () =>
  fixture(async ctx => {
    const mac = join(ctx.home, 'Library', 'Application Support', 'LM Studio');
    await mkdir(mac, { recursive: true });
    assert.deepEqual(
      (await scan({ ...ctx, platform: 'darwin' }, [lmstudio])).tools[0].evidence.map(e => e.path),
      [mac],
    );
    const linux = join(ctx.home, '.config', 'LM Studio');
    await mkdir(linux, { recursive: true });
    assert.deepEqual(
      (await scan({ ...ctx, platform: 'linux' }, [lmstudio])).tools[0].evidence.map(e => e.path),
      [linux],
    );
  }));

test('Archon detected from ARCHON_HOME, project .archon and executable', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.archon'), { recursive: true });
    await mkdir(join(ctx.cwd, '.archon', 'workflows'), { recursive: true });
    const footprint = await scan(ctx, [archon, generic]);
    assert.deepEqual(toolStates(footprint.tools), [['archon', false, true]]);
    assert.equal(footprint.tools[0].evidence.length, 2);
    const custom = join(ctx.home, 'custom');
    await mkdir(custom);
    const home = await scan({ ...ctx, env: { PATH: '', ARCHON_HOME: custom } }, [archon]);
    assert.ok(home.tools[0].evidence.some(e => e.path === custom));
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'archon'), '');
    await chmod(join(bin, 'archon'), 0o755);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [archon, generic]);
    assert.deepEqual(toolStates(installed.tools), [['archon', true, true]]);
  }));

test('Beads detected from project .beads, BEADS_DIR and bd executable', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.cwd, '.beads'), { recursive: true });
    const footprint = await scan(ctx, [beads, generic]);
    assert.deepEqual(toolStates(footprint.tools), [['beads', false, true]]);
    const custom = join(ctx.home, 'custom-beads');
    await mkdir(custom);
    const dir = await scan({ ...ctx, env: { PATH: '', BEADS_DIR: custom } }, [beads]);
    assert.deepEqual(
      dir.tools[0].evidence.map(e => e.path),
      [custom],
    );
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'bd'), '');
    await chmod(join(bin, 'bd'), 0o755);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [beads, generic]);
    assert.deepEqual(toolStates(installed.tools), [['beads', true, true]]);
  }));

test('Caveman detected from caveman executable', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    assert.deepEqual(toolStates((await scan(ctx, [generic])).tools), []);
    await writeFile(join(bin, 'caveman'), '');
    await chmod(join(bin, 'caveman'), 0o755);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [generic]);
    assert.deepEqual(toolStates(installed.tools), [['caveman', true, false]]);
    assert.equal(installed.tools[0].category, 'developer-tool');
    assert.equal(installed.tools[0].evidence[0].path, join(bin, 'caveman'));
  }));

test('Fabric merges Homebrew and both executable paths', async () =>
  fixture(async ctx => {
    const empty = await scan(ctx, [homebrew, generic]);
    assert.equal(
      empty.tools.some(tool => tool.id === 'fabric'),
      false,
    );

    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    for (const name of ['fabric', 'fabric-ai']) {
      await writeFile(join(bin, name), '');
      await chmod(join(bin, name), 0o755);
    }
    const installed = await scan(
      {
        ...ctx,
        env: { PATH: bin },
        probe: {
          async run() {
            return {
              stdout: JSON.stringify({
                formulae: [{ name: 'fabric-ai', installed: [{ version: '1.0.0' }] }],
                casks: [],
              }),
            };
          },
        },
      },
      [homebrew, generic],
    );
    const tool = toolOf(installed, 'fabric');
    assert.equal(tool.installed, true);
    assert.deepEqual(tool.installSources, ['homebrew']);
    assert.deepEqual(
      tool.evidence.filter(evidence => evidence.kind === 'executable').map(evidence => evidence.path),
      [join(bin, 'fabric'), join(bin, 'fabric-ai')],
    );
  }));

test('Promptfoo detects its executable, ignores pf and merges Homebrew evidence', async () =>
  fixture(async ctx => {
    const empty = await scan(ctx, [homebrew, generic]);
    assert.equal(
      empty.tools.some(tool => tool.id === 'promptfoo'),
      false,
    );

    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'pf'), '');
    await chmod(join(bin, 'pf'), 0o755);
    const aliasOnly = await scan({ ...ctx, env: { PATH: bin } }, [generic]);
    assert.equal(
      aliasOnly.tools.some(tool => tool.id === 'promptfoo'),
      false,
    );

    await writeFile(join(bin, 'promptfoo'), '');
    await chmod(join(bin, 'promptfoo'), 0o755);
    const executableOnly = await scan({ ...ctx, env: { PATH: bin } }, [generic]);
    const executableTools = executableOnly.tools.filter(tool => tool.id === 'promptfoo');
    assert.equal(executableTools.length, 1);
    assert.equal(executableTools[0].installed, true);
    assert.deepEqual(
      executableTools[0].evidence.filter(evidence => evidence.kind === 'executable').map(evidence => evidence.path),
      [join(bin, 'promptfoo')],
    );

    const combined = await scan(
      {
        ...ctx,
        env: { PATH: bin },
        probe: {
          async run() {
            return {
              stdout: JSON.stringify({
                formulae: [{ name: 'promptfoo', installed: [{ version: '1.0.0' }] }],
                casks: [],
              }),
            };
          },
        },
      },
      [homebrew, generic],
    );
    const combinedTools = combined.tools.filter(tool => tool.id === 'promptfoo');
    assert.equal(combinedTools.length, 1);
    assert.equal(combinedTools[0].installed, true);
    assert.deepEqual(combinedTools[0].installSources, ['homebrew']);
    assert.deepEqual(
      combinedTools[0].evidence.filter(evidence => evidence.kind === 'executable').map(evidence => evidence.path),
      [join(bin, 'promptfoo')],
    );
  }));

test('GSD Core finds its Claude manifest under an absolute CLAUDE_CONFIG_DIR', async () =>
  fixture(async ctx => {
    const dir = join(ctx.home, 'claude-alt');
    await mkdir(dir);
    await writeFile(join(dir, 'gsd-file-manifest.json'), '{}');
    assert.deepEqual(toolStates((await scan(ctx, [gsd])).tools), []);
    ctx.env.CLAUDE_CONFIG_DIR = dir;
    assert.deepEqual(toolStates((await scan(ctx, [gsd])).tools), [['gsd-core', false, true]]);
  }));

test('GSD Core detected from install manifest and executable, not bare .planning', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.cwd, '.planning'), { recursive: true });
    assert.deepEqual((await scan(ctx, [gsd])).tools, []);
    await mkdir(join(ctx.home, '.config', 'opencode'), { recursive: true });
    await writeFile(join(ctx.home, '.config', 'opencode', 'gsd-file-manifest.json'), '{}');
    const footprint = await scan(ctx, [gsd, generic]);
    assert.deepEqual(toolStates(footprint.tools), [['gsd-core', false, true]]);
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'gsd-tools'), '');
    await chmod(join(bin, 'gsd-tools'), 0o755);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [gsd, generic]);
    assert.deepEqual(toolStates(installed.tools), [['gsd-core', true, true]]);
  }));

test('GSD Core finds its manifest in every runtime folder of its registry and absolute overrides', async () =>
  fixture(async ctx => {
    for (const parts of [['.cursor'], ['.gemini', 'antigravity-cli'], ['.pi', 'agent'], ['.codeium', 'windsurf'], ['.agents']]) {
      const dir = join(ctx.home, ...parts);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'gsd-file-manifest.json'), '{}');
      const report = await scan(ctx, [gsd]);
      assert.deepEqual(toolStates(report.tools), [['gsd-core', false, true]], parts.join('/'));
      await rm(join(dir, 'gsd-file-manifest.json'));
    }

    const custom = join(ctx.home, 'qwen-alt');
    await mkdir(custom);
    await writeFile(join(custom, 'gsd-file-manifest.json'), '{}');
    assert.deepEqual((await scan(ctx, [gsd])).tools, []);
    // A relative override is ignored; an absolute one is followed.
    assert.deepEqual((await scan({ ...ctx, env: { ...ctx.env, QWEN_CONFIG_DIR: 'qwen-alt' } }, [gsd])).tools, []);
    const followed = await scan({ ...ctx, env: { ...ctx.env, QWEN_CONFIG_DIR: custom } }, [gsd]);
    assert.deepEqual(
      followed.tools[0].evidence.map(e => e.path),
      [join(custom, 'gsd-file-manifest.json')],
    );
  }));

test('Copilot CLI, Goose, Amp and Kiro inventory config footprints without claiming shared paths', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.copilot', 'skills', 'review'), { recursive: true });
    await writeFile(join(ctx.home, '.copilot', 'skills', 'review', 'SKILL.md'), '');
    await writeFile(join(ctx.home, '.copilot', 'mcp-config.json'), '{}');
    await mkdir(join(ctx.home, '.config', 'goose', 'recipes'), { recursive: true });
    await writeFile(join(ctx.home, '.config', 'goose', 'config.yaml'), 'GOOSE_PROVIDER: x');
    await writeFile(join(ctx.home, '.config', 'goose', 'recipes', 'r.yaml'), '');
    await mkdir(join(ctx.home, '.config', 'amp', 'plugins'), { recursive: true });
    await writeFile(join(ctx.home, '.config', 'amp', 'settings.json'), '{}');
    await writeFile(join(ctx.home, '.config', 'amp', 'plugins', 'p.ts'), '');
    await mkdir(join(ctx.home, '.config', 'agents', 'skills', 'shared'), { recursive: true });
    await mkdir(join(ctx.cwd, '.kiro', 'steering'), { recursive: true });
    await mkdir(join(ctx.cwd, '.kiro', 'settings'), { recursive: true });
    await writeFile(join(ctx.cwd, '.kiro', 'steering', 'product.md'), '');
    await writeFile(join(ctx.cwd, '.kiro', 'settings', 'mcp.json'), '{}');
    const report = await scan(ctx, [copilot, goose, amp, kiro]);
    assert.deepEqual(toolStates(report.tools), [
      ['amp', false, true],
      ['copilot-cli', false, true],
      ['goose', false, true],
      ['kiro', false, true],
    ]);
    const comps = (id: string) => toolOf(report, id).components.map(c => `${c.kind}:${c.name}`);
    assert.ok(comps('copilot-cli').includes('skill:review'));
    assert.ok(comps('goose').includes('config:config.yaml') && comps('goose').includes('config:r.yaml'));
    assert.ok(comps('amp').includes('plugin:p.ts'));
    assert.equal(
      comps('amp').some(c => c.includes('shared')),
      false,
    );
    assert.ok(comps('kiro').includes('config:product.md'));
    assert.equal(
      report.findings.some(f => f.code === 'malformed-config'),
      false,
    );
  }));

test('Ollama and LM Studio detected from data dirs and executables', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.ollama'), { recursive: true });
    await mkdir(join(ctx.home, '.lmstudio'), { recursive: true });
    const models = join(ctx.home, 'big-disk');
    await mkdir(models);
    const footprint = await scan({ ...ctx, env: { PATH: '', OLLAMA_MODELS: models } }, [ollama, lmstudio, generic]);
    assert.deepEqual(toolStates(footprint.tools), [
      ['lm-studio', false, true],
      ['ollama', false, true],
    ]);
    assert.ok(toolOf(footprint, 'ollama').evidence.some(e => e.path === models));
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    for (const name of ['ollama', 'lms']) {
      await writeFile(join(bin, name), '');
      await chmod(join(bin, name), 0o755);
    }
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [ollama, lmstudio, generic]);
    assert.deepEqual(toolStates(installed.tools), [
      ['lm-studio', true, true],
      ['ollama', true, true],
    ]);
  }));

test('VS Code is installed when its code executable is on PATH', async () =>
  fixture(async ctx => {
    const user = join(ctx.home, '.config', 'Code', 'User');
    await mkdir(user, { recursive: true });
    await writeFile(join(user, 'mcp.json'), JSON.stringify({ servers: {} }));
    const linux = { ...ctx, platform: 'linux' as const };
    const footprint = await scan({ ...linux, env: { PATH: '' } }, [vscodeAdapter, generic]);
    assert.deepEqual(toolStates(footprint.tools), [['vscode', false, true]]);
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    for (const name of ['code', 'code-insiders']) {
      await writeFile(join(bin, name), '');
      await chmod(join(bin, name), 0o755);
    }
    const installed = await scan({ ...linux, env: { PATH: bin } }, [vscodeAdapter, generic]);
    assert.deepEqual(toolStates(installed.tools), [
      ['vscode', true, true],
      ['vscode-insiders', true, false],
    ]);
  }));

test('skill container directories are descended; empty dot dirs and truly missing manifests behave', async () =>
  fixture(async ctx => {
    const skills = join(ctx.home, '.claude', 'skills');
    await mkdir(join(skills, 'synced', 'uuid-1', 'pptx'), { recursive: true });
    await writeFile(join(skills, 'synced', 'uuid-1', 'pptx', 'SKILL.md'), '');
    await writeFile(join(skills, 'synced', '.bucket-x'), '');
    await mkdir(join(skills, '.system', 'imagegen'), { recursive: true });
    await writeFile(join(skills, '.system', 'imagegen', 'SKILL.md'), '');
    await mkdir(join(skills, '.empty'), { recursive: true });
    await mkdir(join(skills, 'broken'), { recursive: true });
    await mkdir(join(skills, 'plain'), { recursive: true });
    await writeFile(join(skills, 'plain', 'SKILL.md'), '');
    const report = await scan(ctx, [claude]);
    const comps = report.tools[0].components
      .filter(c => c.kind === 'skill')
      .map(c => `${c.name}:${c.status}`)
      .sort();
    assert.deepEqual(comps, ['broken:missing', 'imagegen:present', 'plain:present', 'pptx:present']);
    assert.equal(report.findings.filter(f => f.code === 'missing-reference').length, 1);
  }));

test('symlinked skills are surfaced without being followed: linked, broken, outside roots, chained', async () =>
  fixture(async ctx => {
    const shared = join(ctx.home, '.agents', 'skills');
    await mkdir(join(shared, 'real'), { recursive: true });
    await writeFile(join(shared, 'real', 'SKILL.md'), '');
    await mkdir(join(shared, 'nomanifest'), { recursive: true });
    const outside = join(ctx.home, 'elsewhere', 'secret-skill');
    await mkdir(outside, { recursive: true });
    await writeFile(join(outside, 'SKILL.md'), '');
    const skills = join(ctx.home, '.claude', 'skills');
    await mkdir(skills, { recursive: true });
    await mkdir(join(skills, 'own'));
    await writeFile(join(skills, 'own', 'SKILL.md'), '');
    await symlink('../../.agents/skills/real', join(skills, 'real')); // relative, valid
    await symlink(join(shared, 'real'), join(skills, 'abs-real')); // absolute, valid
    await symlink('../../.agents/skills/nope', join(skills, 'broken')); // dangling
    await symlink('../../.agents/skills/nomanifest', join(skills, 'nomani')); // dir without SKILL.md
    await symlink(outside, join(skills, 'escape')); // outside known roots
    await symlink(join(skills, 'real'), join(shared, 'chain')); // target is itself a link
    await symlink('../../.agents/skills/chain', join(skills, 'chained'));
    await symlink('../../.agents/skills/real', join(skills, '.hidden')); // dot-named: ignored
    const report = await scan(ctx, [claude]);
    const skill = (name: string) => report.tools[0].components.find(c => c.kind === 'skill' && c.name === name);
    assert.equal(skill('own')?.linkTarget, undefined);
    assert.deepEqual([skill('real')?.status, skill('real')?.linkTarget], ['present', join(shared, 'real')]);
    assert.equal(skill('abs-real')?.status, 'present');
    assert.equal(skill('broken')?.status, 'missing');
    assert.equal(skill('nomani')?.status, 'missing');
    assert.equal(skill('escape')?.status, 'unverified');
    assert.equal(skill('chained')?.status, 'unverified');
    assert.equal(skill('.hidden'), undefined);
    assert.ok(report.findings.some(f => f.code === 'skill-link-outside-roots' && f.path === join(skills, 'escape')));
    assert.equal(report.findings.filter(f => f.code === 'missing-reference').length, 2);
    const text = renderTerminal({ ...report, view: ['skills'] });
    assert.match(text, /- Claude Code \(7, 6 linked\)/);
    assert.match(
      text,
      /abs-real \(linked\), broken \(broken link\), chained \(unverified link\), escape \(unverified link\), nomani \(broken link\), own, real \(linked\)/,
    );
    assert.match(text, /Total: 7 skill entries, 6 unique/);
  }));

test('skill links into a package name the owning package without following the link', async () =>
  fixture(async ctx => {
    const skills = join(ctx.home, '.claude', 'skills');
    await mkdir(skills, { recursive: true });
    const store = join(ctx.home, 'Library', 'pnpm', 'store', 'v11', 'links', '@', 'fallow', '3.56.0', 'abc', 'node_modules');
    await symlink(join(store, 'fallow', 'skills', 'fallow'), join(skills, 'fallow'));
    await symlink(join(ctx.home, 'lib', 'node_modules', '@acme', 'kit', 'skills', 'kit'), join(skills, 'kit'));
    await symlink(join(ctx.home, 'elsewhere', 'plain'), join(skills, 'plain'));
    await symlink(join(ctx.home, 'lib', 'node_modules', 'outer', 'node_modules', 'inner', 'skills'), join(skills, 'nested'));
    const report = await scan(ctx, [claude]);
    const message = (name: string) =>
      report.findings.find(f => f.code === 'skill-link-outside-roots' && f.path === join(skills, name))?.message;
    assert.equal(message('fallow'), 'Skill link points into the fallow package, outside known skill directories');
    assert.equal(message('kit'), 'Skill link points into the @acme/kit package, outside known skill directories');
    assert.equal(message('plain'), 'Skill link points outside known skill directories');
    assert.equal(message('nested'), 'Skill link points into the inner package, outside known skill directories');
    const skill = report.tools[0].components.find(c => c.kind === 'skill' && c.name === 'fallow');
    assert.equal(skill?.status, 'unverified');
  }));

test('skill links into the packages of the project are checked, not flagged', async () =>
  fixture(async ctx => {
    const skills = join(ctx.cwd, '.claude', 'skills');
    const store = join('node_modules', '.pnpm', 'kit@1.0.0', 'node_modules', 'kit');
    await mkdir(skills, { recursive: true });
    await putFile(join(ctx.cwd, store, 'skills', 'kit', 'SKILL.md'));
    await symlink(join(ctx.cwd, store), join(ctx.cwd, 'node_modules', 'kit'));
    await symlink(join('..', '..', store, 'skills', 'kit'), join(skills, 'stored'));
    await symlink(join('..', '..', 'node_modules', 'kit', 'skills', 'kit'), join(skills, 'through-link'));
    await symlink(join('..', '..', store.replace('1.0.0', '0.9.0'), 'skills', 'kit'), join(skills, 'old-version'));
    const report = await scan(ctx, [claude]);
    const status = (name: string) => report.tools[0].components.find(c => c.name === name)?.status;
    assert.deepEqual(['stored', 'through-link', 'old-version'].map(status), ['present', 'unverified', 'missing']);
    assert.deepEqual(
      report.findings.map(f => f.code),
      ['missing-reference'],
    );
  }));

test('ReadonlyFs.links lists symlink names and raw targets only, never through a symlinked directory', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, 'dir'));
    await writeFile(join(ctx.home, 'dir', 'file'), '');
    await symlink('file', join(ctx.home, 'dir', 'link'));
    await symlink('dir', join(ctx.home, 'dirlink'));
    assert.deepEqual((await ctx.fs.links(join(ctx.home, 'dir'))).value, [{ name: 'link', target: 'file' }]);
    assert.deepEqual(await ctx.fs.links(join(ctx.home, 'dirlink')), {});
    assert.deepEqual(await ctx.fs.links(join(ctx.home, 'missing')), {});
  }));

test('shared skill roots (~/.agents, ~/.config/agents, project .agents) are reported as inferred unattributed resources', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.agents', 'skills', 'afk'), { recursive: true });
    await writeFile(join(ctx.home, '.agents', 'skills', 'afk', 'SKILL.md'), '');
    await mkdir(join(ctx.home, '.config', 'agents', 'skills', 'cfg'), { recursive: true });
    await writeFile(join(ctx.home, '.config', 'agents', 'skills', 'cfg', 'SKILL.md'), '');
    await mkdir(join(ctx.cwd, '.agents', 'skills', 'proj'), { recursive: true });
    await writeFile(join(ctx.cwd, '.agents', 'skills', 'proj', 'SKILL.md'), '');
    await mkdir(join(ctx.home, '.claude', 'skills'), { recursive: true });
    await symlink('../../.agents/skills/afk', join(ctx.home, '.claude', 'skills', 'afk'));
    const report = await scan(ctx, [claude, generic]);
    const shared = toolOf(report, 'generic');
    assert.equal(shared.footprint, true);
    assert.ok(shared.evidence.every(e => e.confidence === 'inferred'));
    assert.deepEqual(shared.components.map(c => `${c.source.scope}:${c.name}:${c.status}`).sort(), [
      'project:proj:present',
      'user:afk:present',
      'user:cfg:present',
    ]);
    const text = renderTerminal({ ...report, view: ['skills'] });
    assert.match(text, /Total: 4 skill entries, 3 unique/); // claude link + 3 shared; the linked skill counts once
    assert.equal(report.findings.length, 0);
  }));

test('footprint basis says what the footprint rests on', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.claude', 'ecc'), { recursive: true });
    await writeFile(join(ctx.home, '.claude', 'ecc', 'install-state.json'), '{}');
    await mkdir(join(ctx.home, '.codeium', 'windsurf', 'memories'), { recursive: true });
    await writeFile(join(ctx.home, '.codeium', 'windsurf', 'memories', 'global_rules.md'), 'x');
    const report = await scan(ctx, [ecc, windsurf, generic]);
    assert.deepEqual(report.tools.find(t => t.id === 'ecc')?.basis, ['config']);
    assert.deepEqual(report.tools.find(t => t.id === 'windsurf')?.basis, ['instructions']);
  }));

test('CodeRabbit CLI is installed by its executable and a footprint by ~/.coderabbit or repository config', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.coderabbit'));
    await writeFile(join(ctx.home, '.coderabbit', 'auth.json'), '{"token":"secret-value"}');
    await writeFile(join(ctx.cwd, '.coderabbit.yaml'), 'reviews: {}\n');
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'coderabbit'), '');
    await chmod(join(bin, 'coderabbit'), 0o755);

    const report = await scan({ ...ctx, env: { PATH: bin } }, [coderabbit, generic]);
    assert.deepEqual(toolStates(report.tools), [['coderabbit', true, true]]);
    const tool = toolOf(report, 'coderabbit');
    assert.deepEqual(
      tool.evidence.filter(e => e.kind !== 'executable').map(e => [e.path, e.scope]),
      [
        [join(ctx.home, '.coderabbit'), 'user'],
        [join(ctx.cwd, '.coderabbit.yaml'), 'project'],
      ],
    );
    // Only presence is checked: the sign-in file's contents never reach the report.
    assert.equal(JSON.stringify(report).includes('secret-value'), false);
  }));

test('Fallow project config files create footprint only and .fallow cache does not', async () =>
  fixture(async ctx => {
    const configs = ['.fallowrc.json', '.fallowrc.jsonc', 'fallow.toml', '.fallow.toml'];
    for (const config of configs) {
      await writeFile(join(ctx.cwd, config), '');
      const report = await scan(ctx, [fallow]);
      assert.deepEqual(toolStates(report.tools), [['fallow', false, true]], config);
      assert.ok(
        report.tools[0].evidence.some(e => e.path === join(ctx.cwd, config) && e.scope === 'project'),
        config,
      );
      await rm(join(ctx.cwd, config));
    }

    await mkdir(join(ctx.cwd, '.fallow', 'cache'), { recursive: true });
    assert.deepEqual((await scan(ctx, [fallow])).tools, []);
  }));

test('Fallow executable and project config evidence merge to installed and footprint', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'fallow'), '');
    await chmod(join(bin, 'fallow'), 0o755);
    await writeFile(join(ctx.cwd, '.fallowrc.json'), '{}');

    const report = await scan({ ...ctx, env: { PATH: bin } }, [fallow, generic]);
    assert.deepEqual(toolStates(report.tools), [['fallow', true, true]]);
    assert.ok(toolOf(report, 'fallow').evidence.some(e => e.kind === 'executable'));
    assert.ok(toolOf(report, 'fallow').evidence.some(e => e.path === join(ctx.cwd, '.fallowrc.json')));
  }));

test('Impeccable is a footprint from its skill in any agent folder, resting on skills', async () =>
  fixture(async ctx => {
    const xdg = join(ctx.home, 'xdg');
    const custom = join(ctx.home, 'claude-alt');
    const codexHome = join(ctx.home, 'codex-alt');
    const env = { ...ctx.env, XDG_CONFIG_HOME: xdg, CLAUDE_CONFIG_DIR: custom, CODEX_HOME: codexHome, HERMES_HOME: 'relative' };
    const cases = [
      [join(ctx.home, '.agents', 'skills'), 'user'],
      [join(ctx.home, '.claude', 'skills'), 'user'],
      [join(custom, 'skills'), 'user'],
      [join(ctx.home, '.codex', 'skills'), 'user'],
      [join(codexHome, 'skills'), 'user'],
      [join(ctx.home, '.copilot', 'skills'), 'user'],
      [join(ctx.home, '.gemini', 'config', 'skills'), 'user'],
      [join(ctx.home, '.hermes', 'skills'), 'user'],
      [join(ctx.home, '.pi', 'agent', 'skills'), 'user'],
      [join(xdg, 'opencode', 'skills'), 'user'],
      [join(xdg, 'devin', 'skills'), 'user'],
      [join(ctx.home, 'workspace', 'custom-skills'), 'user'],
      [join(ctx.cwd, '.claude', 'skills'), 'project'],
      [join(ctx.cwd, '.codex', 'skills'), 'project'],
      [join(ctx.cwd, '.github', 'skills'), 'project'],
    ] as const;
    for (const [root, scope] of cases) {
      const skill = join(root, 'impeccable');
      await mkdir(skill, { recursive: true });
      // A folder without SKILL.md is not the skill.
      assert.deepEqual((await scan({ ...ctx, env }, [impeccable])).tools, [], root);
      await writeFile(join(skill, 'SKILL.md'), '');
      const { tools } = await scan({ ...ctx, env }, [impeccable]);
      assert.deepEqual(toolStates(tools), [['impeccable', false, true]], root);
      assert.deepEqual(tools[0].basis, ['skills']);
      assert.deepEqual(
        tools[0].evidence.map(e => [e.path, e.scope]),
        [[skill, scope]],
      );
      await rm(skill, { recursive: true });
    }
  }));

test('Impeccable is a footprint from its home folder or project config, and installed by its executable', async () =>
  fixture(async ctx => {
    // A bare project .impeccable/ (screenshots, caches) is not evidence.
    await mkdir(join(ctx.cwd, '.impeccable'));
    assert.deepEqual((await scan(ctx, [impeccable])).tools, []);
    await writeFile(join(ctx.cwd, '.impeccable', 'config.json'), '{}');
    assert.deepEqual(toolStates((await scan(ctx, [impeccable])).tools), [['impeccable', false, true]]);

    const custom = join(ctx.home, 'imp-alt');
    await mkdir(custom);
    await mkdir(join(ctx.home, '.impeccable'));
    const userPaths = async (value?: string) =>
      (await scan({ ...ctx, env: { ...ctx.env, ...(value && { IMPECCABLE_HOME: value }) } }, [impeccable])).tools[0].evidence
        .filter(e => e.scope === 'user')
        .map(e => e.path);
    assert.deepEqual(await userPaths(), [join(ctx.home, '.impeccable')]);
    assert.deepEqual(await userPaths('imp-alt'), [join(ctx.home, '.impeccable')]);
    assert.deepEqual(await userPaths(custom), [custom]);

    const bin = join(ctx.home, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'impeccable'), '');
    await chmod(join(bin, 'impeccable'), 0o755);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [impeccable, generic]);
    assert.deepEqual(toolStates(installed.tools), [['impeccable', true, true]]);

    // Run from home, ~/.impeccable is the user folder only, never also a project.
    await writeFile(join(ctx.home, '.impeccable', 'config.json'), '{}');
    const atHome = await scan({ ...ctx, cwd: ctx.home }, [impeccable]);
    assert.deepEqual(
      atHome.tools[0].evidence.map(e => e.scope),
      ['user'],
    );
  }));

test('React Doctor is a footprint from its project config or its skill, and installed by its executable', async () =>
  fixture(async ctx => {
    const only = async (path: string, scope: string) => {
      const { tools } = await scan(ctx, [reactDoctor]);
      assert.deepEqual(toolStates(tools), [['react-doctor', false, true]], path);
      assert.deepEqual(
        tools[0].evidence.map(e => [e.path, e.scope]),
        [[path, scope]],
      );
      await rm(path, { recursive: true });
    };
    const extensions = ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs', 'json', 'jsonc'];
    for (const name of [...extensions.map(extension => `doctor.config.${extension}`), 'react-doctor.config.json']) {
      await putFile(join(ctx.cwd, name), '{}');
      await only(join(ctx.cwd, name), 'project');
    }
    const skillRoots: [string, string][] = [
      [join(ctx.home, '.agents', 'skills'), 'user'],
      [join(ctx.home, '.claude', 'skills'), 'user'],
      [join(ctx.cwd, '.agents', 'skills'), 'project'],
      [join(ctx.cwd, '.windsurf', 'skills'), 'project'],
    ];
    for (const [root, scope] of skillRoots) {
      await putFile(join(root, 'react-doctor', 'SKILL.md'));
      await only(join(root, 'react-doctor'), scope);
    }
    // Neither another product's doctor file nor a scratch folder is evidence.
    await putFile(join(ctx.cwd, 'doctor.config.yaml'));
    await mkdir(join(ctx.cwd, '.react-doctor'));
    assert.deepEqual((await scan(ctx, [reactDoctor])).tools, []);

    const bin = join(ctx.home, 'bin');
    await putFile(join(bin, 'react-doctor'));
    await chmod(join(bin, 'react-doctor'), 0o755);
    const installed = await scan({ ...ctx, env: { PATH: bin } }, [reactDoctor, generic]);
    // The emptied ~/.agents/skills folder is still reported separately, as shared skills.
    assert.deepEqual(toolStates([toolOf(installed, 'react-doctor')]), [['react-doctor', true, false]]);
  }));

test('React Doctor in the home folder is the user skill only', async () =>
  fixture(async ctx => {
    await putFile(join(ctx.home, '.agents', 'skills', 'react-doctor', 'SKILL.md'));
    const { tools } = await scan({ ...ctx, cwd: ctx.home }, [reactDoctor]);
    assert.deepEqual(
      tools[0].evidence.map(e => e.scope),
      ['user'],
    );
  }));

// A repository in ctx.cwd, scanned from packages/web/src. `found` lists a tool's evidence paths relative to the repository.
async function fromSubfolder(
  run: (repo: { put: (path: string) => Promise<void>; found: (adapter: Adapter) => Promise<string[]> }) => Promise<void>,
) {
  await fixture(async ctx => {
    const root = ctx.cwd;
    const cwd = join(root, 'packages', 'web', 'src');
    await mkdir(join(root, '.git'));
    await mkdir(cwd, { recursive: true });
    await run({
      put: path => putFile(join(root, path), '{}'),
      found: async adapter => {
        const { tools } = await scan({ ...ctx, cwd }, [adapter]);
        return tools.flatMap(tool => tool.evidence.map(e => relative(root, e.path).replaceAll(sep, '/')));
      },
    });
  });
}

test('Fallow config is found in the nearest folder up to the repository root', async () =>
  fromSubfolder(async ({ put, found }) => {
    await put('../.fallowrc.json');
    assert.deepEqual(await found(fallow), []);
    await put('fallow.toml');
    assert.deepEqual(await found(fallow), ['fallow.toml']);
    await put('packages/.fallowrc.json');
    assert.deepEqual(await found(fallow), ['packages/.fallowrc.json']);
  }));

test('React Doctor config is found up to the repository or monorepo root', async () => {
  await fromSubfolder(async ({ put, found }) => {
    await put('../doctor.config.ts');
    assert.deepEqual(await found(reactDoctor), []);
    await put('doctor.config.json');
    await put('packages/web/package.json');
    assert.deepEqual(await found(reactDoctor), ['doctor.config.json']);
    await put('packages/web/doctor.config.ts');
    assert.deepEqual(await found(reactDoctor), ['packages/web/doctor.config.ts']);
  });
  // A monorepo root inside the repository ends the search, after its own folder is checked.
  for (const marker of ['pnpm-workspace.yaml', 'nx.json']) {
    await fromSubfolder(async ({ put, found }) => {
      await put('doctor.config.json');
      await put(`packages/${marker}`);
      assert.deepEqual(await found(reactDoctor), [], marker);
      await put('packages/doctor.config.js');
      assert.deepEqual(await found(reactDoctor), ['packages/doctor.config.js'], marker);
    });
  }
  for (const workspaces of [['*'], { packages: ['*'] }]) {
    await fixture(async ctx => {
      await mkdir(join(ctx.cwd, '.git'));
      await putFile(join(ctx.cwd, 'doctor.config.json'), '{}');
      await putFile(join(ctx.cwd, 'mono', 'package.json'), { workspaces });
      await mkdir(join(ctx.cwd, 'mono', 'web'));
      assert.deepEqual((await scan({ ...ctx, cwd: join(ctx.cwd, 'mono', 'web') }, [reactDoctor])).tools, []);
    });
  }
});

test('Impeccable project config is found up to the repository root, but never in the home folder', async () => {
  await fromSubfolder(async ({ put, found }) => {
    await put('.impeccable/config.json');
    assert.deepEqual(await found(impeccable), ['.impeccable/config.json']);
    await put('packages/.impeccable/config.local.json');
    assert.deepEqual(await found(impeccable), ['packages/.impeccable/config.local.json']);
  });
  await fixture(async ctx => {
    await mkdir(join(ctx.home, '.git'));
    await mkdir(join(ctx.home, 'sub'));
    await putFile(join(ctx.home, '.impeccable', 'config.json'), '{}');
    const { tools } = await scan({ ...ctx, cwd: join(ctx.home, 'sub') }, [impeccable]);
    assert.deepEqual(
      tools[0].evidence.map(e => e.scope),
      ['user'],
    );
  });
});

test('CodeRabbit config is found in the current folder or the repository root, not between', async () =>
  fromSubfolder(async ({ put, found }) => {
    await put('packages/.coderabbit.yaml');
    assert.deepEqual(await found(coderabbit), []);
    await put('.coderabbit.yaml');
    assert.deepEqual(await found(coderabbit), ['.coderabbit.yaml']);
    await put('packages/web/src/.coderabbit.yaml');
    assert.deepEqual(await found(coderabbit), ['packages/web/src/.coderabbit.yaml']);
  }));

// `name` or `name (off)` for each of a tool's components of one kind, sorted.
const states = (tool: Tool, kind: string) =>
  tool.components
    .filter(c => c.kind === kind)
    .map(c => c.name + (c.disabled ? ' (off)' : ''))
    .sort();

test('Codex lists the plugins in config.toml and marks the ones turned off', async () =>
  fixture(async ctx => {
    const config = join(ctx.home, '.codex', 'config.toml');
    const plugins = '[plugins."on@mk"]\nenabled = true\n[plugins."off@mk"]\nenabled = false\n[plugins."unset@mk"]\n';
    await putFile(config, plugins);
    // Policy, not a list of plugins.
    await putFile(join(ctx.cwd, '.codex', 'hooks.json'), { plugins: { 'other@mk': {} } });
    const tool = toolOf(await scan(ctx, [codex]), 'codex');
    assert.deepEqual(states(tool, 'plugin'), ['off@mk (off)', 'on@mk', 'unset@mk']);
    assert.ok(tool.capabilities.includes('plugins'));
    // `_default` is not a plugin; it decides for plugins without their own `enabled`.
    await putFile(config, `${plugins}[plugins._default]\nenabled = false\n`);
    assert.deepEqual(states(toolOf(await scan(ctx, [codex]), 'codex'), 'plugin'), ['off@mk (off)', 'on@mk', 'unset@mk (off)']);
  }));

test('Codex marks MCP servers turned off with enabled = false', async () =>
  fixture(async ctx => {
    await putFile(
      join(ctx.home, '.codex', 'config.toml'),
      '[mcp_servers.on]\ncommand = "x"\n[mcp_servers.off]\ncommand = "x"\nenabled = false\n',
    );
    const tool = toolOf(await scan(ctx, [codex]), 'codex');
    assert.deepEqual(states(tool, 'mcp'), ['off (off)', 'on']);
    assert.equal('disabled' in tool.components.filter(c => c.name === 'on')[0], false);
  }));

test('Codex marks skills turned off by name or path in the user config, the last match winning', async () =>
  fixture(async ctx => {
    const user = join(ctx.home, '.codex');
    for (const name of ['by-name', 'by-path', 'by-home-path', 'back-on', 'both-keys', 'kept'])
      await putFile(join(user, 'skills', name, 'SKILL.md'));
    await putFile(join(ctx.cwd, '.codex', 'skills', 'project-skill', 'SKILL.md'));
    const rule = (selector: string, enabled = false) => `[[skills.config]]\n${selector}\nenabled = ${enabled}\n`;
    const path = (name: string) => `path = ${JSON.stringify(join(user, 'skills', name, 'SKILL.md'))}`;
    await putFile(
      join(user, 'config.toml'),
      [
        rule('name = "by-name"'),
        rule(path('by-path')),
        rule('path = "~/.codex/skills/by-home-path/SKILL.md"'),
        rule('name = "back-on"'),
        rule(path('back-on'), true),
        // Codex ignores an entry with both selectors.
        rule(`name = "both-keys"\n${path('both-keys')}`),
        rule('name = "project-skill"'),
      ].join(''),
    );
    // Codex reads these rules only from the user config.
    await putFile(join(ctx.cwd, '.codex', 'config.toml'), rule('name = "kept"'));
    const tool = toolOf(await scan(ctx, [codex]), 'codex');
    assert.deepEqual(states(tool, 'skill'), [
      'back-on',
      'both-keys',
      'by-home-path (off)',
      'by-name (off)',
      'by-path (off)',
      'kept',
      'project-skill (off)',
    ]);
  }));

test('Codex reads project .codex folders and AGENTS.md at each level up to the repository root', async () =>
  fromSubfolder(async ({ put, found }) => {
    await put('../.codex/config.toml');
    await put('../AGENTS.md');
    // AGENTS.md is shared with other agents, so alone it is not a Codex footprint.
    await put('AGENTS.md');
    assert.deepEqual(await found(codex), []);
    await put('.codex/hooks.json');
    await put('.codex/rules/team.rules');
    await put('packages/.codex/skills/mid/SKILL.md');
    await put('packages/AGENTS.override.md');
    assert.deepEqual((await found(codex)).sort(), [
      '.codex/hooks.json',
      '.codex/rules',
      'AGENTS.md',
      'packages/.codex/skills',
      'packages/AGENTS.override.md',
    ]);
  }));

test('Codex does not read its own home folder as a project folder', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.git'));
    await mkdir(join(ctx.home, 'sub'));
    await putFile(join(ctx.home, '.codex', 'config.toml'), '[mcp_servers.one]\ncommand = "x"\n');
    const tool = toolOf(await scan({ ...ctx, cwd: join(ctx.home, 'sub') }, [codex]), 'codex');
    assert.deepEqual(
      tool.evidence.map(e => e.scope),
      ['user'],
    );
  }));

test('Codex lists its user instructions and .rules files, never their contents', async () =>
  fixture(async ctx => {
    const user = join(ctx.home, '.codex');
    await putFile(join(user, 'AGENTS.md'), 'private-text');
    await putFile(join(user, 'AGENTS.override.md'), 'private-text');
    await putFile(join(user, 'rules', 'default.rules'), 'private-text');
    await putFile(join(user, 'rules', 'notes.txt'), 'private-text');
    const report = await scan(ctx, [codex]);
    const tool = toolOf(report, 'codex');
    assert.deepEqual(states(tool, 'config'), ['AGENTS.md', 'AGENTS.override.md', 'default.rules']);
    assert.deepEqual(tool.basis, ['instructions', 'rules']);
    assert.ok(!JSON.stringify(report).includes('private-text'));
  }));

test('Shared project skills are found at each level up to the repository root', async () =>
  fromSubfolder(async ({ put, found }) => {
    await put('../.agents/skills/outside/SKILL.md');
    await put('.agents/skills/top/SKILL.md');
    await put('packages/.agents/skills/mid/SKILL.md');
    assert.deepEqual((await found(generic)).sort(), ['.agents/skills', 'packages/.agents/skills']);
  }));

test('Codex lists hook events from hooks.json and config.toml, ignoring trust state and unsupported events', async () =>
  fixture(async ctx => {
    const user = join(ctx.home, '.codex');
    const project = join(ctx.cwd, '.codex');
    await mkdir(user);
    await mkdir(project);
    const group = [{ hooks: [{ type: 'command', command: 'private-command' }] }];
    await writeFile(join(user, 'hooks.json'), JSON.stringify({ hooks: { PreToolUse: group, PostToolUseFailure: group } }));
    await writeFile(
      join(user, 'config.toml'),
      '[[hooks.Stop]]\nhooks = [{ type = "command", command = "private-command" }]\n[hooks.state."private-key"]\nenabled = true\n',
    );
    await writeFile(join(project, 'hooks.json'), JSON.stringify({ hooks: { SessionStart: group } }));

    const report = await scan(ctx, [codex]);
    const tool = toolOf(report, 'codex');
    const hooks = tool.components.filter(item => item.kind === 'hook').map(item => `${item.source.scope}:${item.name}`);
    assert.deepEqual(hooks.sort(), ['project:SessionStart', 'user:PreToolUse', 'user:Stop']);
    assert.ok(tool.capabilities.includes('hooks'));
    assert.doesNotMatch(JSON.stringify(report), /private-/);
  }));

test('Codex reports a malformed hooks.json', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.codex'));
    const path = join(ctx.home, '.codex', 'hooks.json');
    await writeFile(path, '{');
    const report = await scan(ctx, [codex]);
    assert.deepEqual(
      report.findings.map(item => [item.code, item.path]),
      [['malformed-config', path]],
    );
  }));

async function writeSyncedPlugin(claudeDir: string, bucket: string, folder: string, name: string): Promise<void> {
  const manifest = join(claudeDir, 'plugins', 'synced', bucket, folder, '.claude-plugin');
  await mkdir(manifest, { recursive: true });
  await writeFile(join(manifest, 'plugin.json'), JSON.stringify({ name, version: '1.0.0' }));
}

const pluginNames = (tool: Tool) => tool.components.filter(item => item.kind === 'plugin').map(item => [item.name, item.status]);

test('Claude Code lists synced plugins by manifest name, skipping hidden folders and stray files', async () =>
  fixture(async ctx => {
    const claudeDir = join(ctx.home, '.claude');
    await writeSyncedPlugin(claudeDir, 'account', '0a1b-uuid', 'superpowers');
    await writeSyncedPlugin(claudeDir, 'account', 'unifi~g2', 'unifi');
    await writeSyncedPlugin(claudeDir, '.bucket-account', 'internal', 'hidden-bucket');
    await writeSyncedPlugin(claudeDir, 'account', '.staging', 'hidden-plugin');
    await writeFile(join(claudeDir, 'plugins', 'synced', 'account', 'manifest.json'), '{}');
    const report = await scan(ctx, [claude]);
    assert.deepEqual(pluginNames(toolOf(report, 'claude-code')), [
      ['superpowers', 'present'],
      ['unifi', 'present'],
    ]);
    assert.deepEqual(report.findings, []);
  }));

test('Claude Code reads synced plugins from an absolute CLAUDE_CONFIG_DIR', async () =>
  fixture(async ctx => {
    const claudeDir = join(ctx.home, 'custom-claude');
    await writeSyncedPlugin(claudeDir, 'account', 'one', 'moved');
    await writeSyncedPlugin(join(ctx.home, '.claude'), 'account', 'two', 'default-folder');
    const report = await scan({ ...ctx, env: { PATH: '', CLAUDE_CONFIG_DIR: claudeDir } }, [claude]);
    assert.deepEqual(pluginNames(toolOf(report, 'claude-code')), [['moved', 'present']]);
  }));

test('Claude Code reports unreadable synced plugin folders and still lists the readable ones', async () =>
  fixture(async ctx => {
    const claudeDir = join(ctx.home, '.claude');
    const synced = join(claudeDir, 'plugins', 'synced');
    await writeSyncedPlugin(claudeDir, 'blocked', 'one', 'hidden');
    await writeSyncedPlugin(claudeDir, 'open', 'two', 'visible');
    await writeFile(join(synced, 'stray.json'), '{}');
    const unreadable = (blocked: string): ScanContext => ({
      ...ctx,
      fs: { ...ctx.fs, list: async path => (path === blocked ? { error: 'unreadable' } : ctx.fs.list(path)) },
    });
    const account = await scan(unreadable(join(synced, 'blocked')), [claude]);
    assert.deepEqual(pluginNames(toolOf(account, 'claude-code')), [['visible', 'present']]);
    assert.deepEqual(
      account.findings.map(item => [item.code, item.path, item.toolIds, item.kinds]),
      [['unreadable-directory', join(synced, 'blocked'), ['claude-code'], ['plugin']]],
    );
    const root = await scan(unreadable(synced), [claude]);
    assert.deepEqual(
      root.findings.map(item => [item.code, item.path]),
      [['unreadable-directory', synced]],
    );
  }));

// Writes a file (objects as JSON), creating its folder.
async function putFile(path: string, content: string | object = '') {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, typeof content === 'string' ? content : JSON.stringify(content));
}

// A tool's components of one kind as sorted `name:scope`.
const scoped = (tool: Tool, kind: string) =>
  tool.components
    .filter(c => c.kind === kind)
    .map(c => `${c.name}:${c.source.scope}`)
    .sort();

test('Warp settings are found per platform and channel', async () => {
  const cases: [NodeJS.Platform, string[], NodeJS.ProcessEnv?][] = [
    ['darwin', ['.warp']],
    ['darwin', ['.warp-preview']],
    ['linux', ['.config', 'warp-terminal']],
    ['linux', ['.config', 'warp-terminal-preview']],
    ['linux', ['xdg', 'warp-terminal'], { XDG_CONFIG_HOME: 'xdg' }],
    ['win32', ['Local', 'warp', 'Warp', 'config'], { LOCALAPPDATA: 'Local' }],
    ['win32', ['Local', 'warp', 'WarpPreview', 'config'], { LOCALAPPDATA: 'Local' }],
    ['darwin', ['.warp_cli']],
    ['linux', ['.config', 'warp-terminal', 'cli']],
    ['linux', ['xdg', 'warp-terminal', 'cli'], { XDG_CONFIG_HOME: 'xdg' }],
    ['win32', ['Local', 'warp', 'Warp', 'config', 'cli'], { LOCALAPPDATA: 'Local' }],
  ];
  for (const [platform, folder, env = {}] of cases) {
    await fixture(async ctx => {
      ctx.platform = platform;
      for (const [name, value] of Object.entries(env)) ctx.env[name] = join(ctx.home, value as string);
      const settings = join(ctx.home, ...folder, 'settings.toml');
      await putFile(settings, '[general]\n');
      const tool = toolOf(await scan(ctx, [warp]), 'warp');
      assert.deepEqual([tool.installed, tool.footprint], [false, true], settings);
      assert.deepEqual(
        tool.evidence.map(e => e.path),
        [settings],
      );
    });
  }
});

test('Warp launchers count only under distinctive names or in the install folder', async () => {
  await fixture(async ctx => {
    const bin = join(ctx.home, 'bin');
    ctx.env.PATH = bin;
    for (const name of ['oz', 'warp']) {
      await putFile(join(bin, name), '#!/bin/sh\nexit 4\n');
      await chmod(join(bin, name), 0o755);
    }
    assert.deepEqual((await scan(ctx, [warp])).tools, []);
    await putFile(join(bin, 'warp-terminal'), '#!/bin/sh\nexit 4\n');
    await chmod(join(bin, 'warp-terminal'), 0o755);
    assert.equal(toolOf(await scan(ctx, [warp]), 'warp').installed, true);
  });
  await fixture(async ctx => {
    const target = join(ctx.home, '.warp', 'tui', 'warp-tui');
    await putFile(target, '#!/bin/sh\nexit 4\n');
    await chmod(target, 0o755);
    const launcher = join(ctx.home, '.local', 'bin', 'warp');
    await mkdir(dirname(launcher), { recursive: true });
    await symlink(target, launcher);
    const tool = toolOf(await scan(ctx, [warp]), 'warp');
    assert.equal(tool.installed, true);
    assert.ok(tool.evidence.some(e => e.kind === 'executable' && e.path === launcher));
  });
});

test('The Warp app on Windows is found in its install folder, for one user or for all', async () => {
  for (const [variable, folder, name] of [
    ['LOCALAPPDATA', ['Programs', 'Warp'], 'warp.exe'],
    ['LOCALAPPDATA', ['Programs', 'Warp', 'bin'], 'oz.cmd'],
    ['ProgramFiles', ['Warp'], 'warp.exe'],
  ] as const) {
    await fixture(async ctx => {
      ctx.platform = 'win32';
      ctx.env[variable] = join(ctx.home, 'root');
      const app = join(ctx.home, 'root', ...folder, name);
      await putFile(app);
      const tool = toolOf(await scan(ctx, [warp]), 'warp');
      assert.equal(tool.installed, true);
      assert.deepEqual(
        tool.evidence.map(e => [e.kind, e.path.toLowerCase()]),
        [['executable', app.toLowerCase()]],
      );
      ctx.platform = 'linux';
      assert.deepEqual((await scan(ctx, [warp])).tools, []);
    });
  }
});

test('Warp CLI install folder alone is a footprint', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, '.warp', 'tui'), { recursive: true });
    const tool = toolOf(await scan(ctx, [warp]), 'warp');
    assert.deepEqual([tool.installed, tool.footprint], [false, true]);
  }));

test('Warp MCP files accept every documented layout', async () =>
  fixture(async ctx => {
    const server = { command: 'secret-cmd' };
    const layouts: [object, string[]][] = [
      [{ mcpServers: { one: server } }, ['one:user']],
      [{ mcp_servers: { one: server } }, ['one:user']],
      [{ servers: { one: server } }, ['one:user']],
      [{ mcp: { servers: { one: server } } }, ['one:user']],
      [{ $schema: 'x', options: { debug: true }, one: server }, ['one:user']],
      [{ one: { url: 'https://secret.invalid' } }, ['one:user']],
      [{ mcpServers: {} }, []],
    ];
    for (const [layout, expected] of layouts) {
      await putFile(join(ctx.home, '.warp', '.mcp.json'), layout);
      const report = await scan(ctx, [warp]);
      assert.deepEqual(scoped(toolOf(report, 'warp'), 'mcp'), expected, JSON.stringify(layout));
      assert.equal(JSON.stringify(report).includes('secret'), false);
    }
  }));

test('Warp settings never declare MCP servers', async () =>
  fixture(async ctx => {
    ctx.platform = 'darwin';
    await putFile(join(ctx.home, '.warp', 'settings.toml'), '[tools]\ncommand = "x"\n[mcpServers.fake]\ncommand = "x"\n');
    assert.deepEqual(scoped(toolOf(await scan(ctx, [warp]), 'warp'), 'mcp'), []);
  }));

test('Warp reads project files from the repository root down', async () =>
  fixture(async ctx => {
    const root = ctx.cwd;
    ctx.cwd = join(root, 'ui');
    await mkdir(join(root, '.git'));
    await putFile(join(root, '.warp', '.mcp.json'), { mcpServers: { root: {} } });
    await putFile(join(ctx.cwd, '.warp', '.mcp.json'), { mcpServers: { nested: {} } });
    await putFile(join(root, '.warp', 'skills', 'a', 'SKILL.md'));
    await putFile(join(ctx.cwd, '.warp', 'skills', 'b', 'SKILL.md'));
    for (const name of ['WARP.md', 'AGENTS.md']) {
      await putFile(join(root, name));
      await putFile(join(ctx.cwd, name));
    }
    const tool = toolOf(await scan(ctx, [warp]), 'warp');
    assert.deepEqual(scoped(tool, 'mcp'), ['root:project']);
    assert.deepEqual(scoped(tool, 'skill'), ['a:project', 'b:project']);
    assert.deepEqual(scoped(tool, 'config'), [
      '.mcp.json:project',
      'AGENTS.md:project',
      'AGENTS.md:project',
      'WARP.md:project',
      'WARP.md:project',
    ]);
  }));

test('Warp in the home folder is not also a project', async () =>
  fixture(async ctx => {
    await putFile(join(ctx.home, '.warp', '.mcp.json'), { mcpServers: { one: {} } });
    await putFile(join(ctx.home, '.warp', 'skills', 'a', 'SKILL.md'));
    for (const name of ['WARP.md', 'AGENTS.md']) await putFile(join(ctx.home, name));
    await putFile(join(ctx.home, '.mcp.json'), { mcpServers: { other: {} } });
    ctx.cwd = ctx.home;
    const atHome = toolOf(await scan(ctx, [warp]), 'warp');
    assert.deepEqual([scoped(atHome, 'mcp'), scoped(atHome, 'skill')], [['one:user'], ['a:user']]);
    assert.deepEqual(
      atHome.evidence.filter(e => e.scope === 'project'),
      [],
    );
    // A home folder that is itself a repository (dotfiles): its root is home, so a subfolder is not taken for the root.
    await mkdir(join(ctx.home, '.git'));
    ctx.cwd = join(ctx.home, 'sub');
    await putFile(join(ctx.cwd, '.warp', '.mcp.json'), { mcpServers: { nested: {} } });
    assert.deepEqual(scoped(toolOf(await scan(ctx, [warp]), 'warp'), 'mcp'), ['one:user']);
  }));

test('Shared files alone never show Warp', async () =>
  fixture(async ctx => {
    await putFile(join(ctx.cwd, 'AGENTS.md'));
    await putFile(join(ctx.home, '.agents', 'AGENTS.md'));
    await putFile(join(ctx.cwd, '.mcp.json'), { mcpServers: { shared: {} } });
    await putFile(join(ctx.cwd, '.agents', '.mcp.json'), { mcpServers: { agents: {} } });
    assert.deepEqual((await scan(ctx, [warp])).tools, []);
    await putFile(join(ctx.home, '.warp', '.mcp.json'), { mcpServers: {} });
    const tool = toolOf(await scan(ctx, [warp]), 'warp');
    assert.deepEqual(scoped(tool, 'mcp'), ['agents:project', 'shared:project']);
    assert.deepEqual(
      scoped(tool, 'config').filter(name => name.startsWith('AGENTS.md')),
      ['AGENTS.md:project', 'AGENTS.md:user'],
    );
  }));

test("Other agents' MCP configuration is not credited to Warp", async () =>
  fixture(async ctx => {
    await putFile(join(ctx.home, '.warp', '.mcp.json'), { mcpServers: {} });
    await putFile(join(ctx.home, '.claude.json'), { mcpServers: { claude: {} } });
    await putFile(join(ctx.home, '.codex', 'config.toml'), '[mcp_servers.codex]\ncommand = "x"\n');
    await putFile(join(ctx.home, '.agents', '.mcp.json'), { mcpServers: { agents: {} } });
    assert.deepEqual(scoped(toolOf(await scan(ctx, [warp]), 'warp'), 'mcp'), []);
  }));

test('Warp skills linked to the repository shared skills are present from a subfolder', async () =>
  fixture(async ctx => {
    const root = ctx.cwd;
    ctx.cwd = join(root, 'ui');
    await mkdir(join(root, '.git'));
    await mkdir(ctx.cwd);
    await putFile(join(root, '.agents', 'skills', 's', 'SKILL.md'));
    await mkdir(join(root, '.warp', 'skills'), { recursive: true });
    await symlink(join('..', '..', '.agents', 'skills', 's'), join(root, '.warp', 'skills', 's'));
    const report = await scan(ctx, [warp]);
    const skill = toolOf(report, 'warp').components.find(c => c.kind === 'skill');
    assert.deepEqual([skill?.name, skill?.status], ['s', 'present']);
    assert.deepEqual(report.findings, []);
  }));

test('Warp Windows CLI folders and the Oz Preview launcher are found', async () => {
  await fixture(async ctx => {
    ctx.platform = 'win32';
    ctx.env.LOCALAPPDATA = join(ctx.home, 'Local');
    const tui = join(ctx.env.LOCALAPPDATA, 'Warp', 'tui');
    await mkdir(tui, { recursive: true });
    const footprint = toolOf(await scan(ctx, [warp]), 'warp');
    assert.deepEqual([footprint.installed, footprint.evidence.map(e => e.path)], [false, [tui]]);
    await putFile(join(ctx.env.LOCALAPPDATA, 'Warp', 'bin', 'warp.cmd'), '@exit /b 4');
    assert.equal(toolOf(await scan(ctx, [warp]), 'warp').installed, true);
  });
  await fixture(async ctx => {
    ctx.env.PATH = join(ctx.home, 'bin');
    const oz = join(ctx.env.PATH, 'oz-preview');
    await putFile(oz, '#!/bin/sh\nexit 4\n');
    await chmod(oz, 0o755);
    assert.equal(toolOf(await scan(ctx, [warp]), 'warp').installed, true);
  });
});

test('A relative XDG_CONFIG_HOME is ignored for Warp settings', async () =>
  fixture(async ctx => {
    ctx.env.XDG_CONFIG_HOME = 'relative';
    await putFile(join(ctx.home, '.config', 'warp-terminal', 'settings.toml'), '[general]\n');
    assert.equal(toolOf(await scan(ctx, [warp]), 'warp').footprint, true);
  }));

test('Grok Build desktop reads project files up to the repository root, .mdc rules and instructions', async () =>
  fixture(async ctx => {
    const root = ctx.cwd;
    ctx.cwd = join(root, 'pkg');
    await mkdir(join(root, '.git'));
    await mkdir(ctx.cwd);
    await putFile(join(root, 'AGENTS.md'));
    await putFile(join(root, 'CLAUDE.md'));
    // Files other clients read do not show the app on their own.
    assert.deepEqual((await scan(ctx, [cursor])).tools, []);
    await putFile(join(root, '.cursorrules'));
    await putFile(join(root, '.cursor', 'mcp.json'), { mcpServers: { rootServer: {} } });
    await putFile(join(root, '.cursor', 'hooks.json'), { hooks: { stop: [] } });
    await putFile(join(root, '.cursor', 'skills', 'deploy', 'SKILL.md'));
    await putFile(join(root, '.cursor', 'rules', 'style.mdc'));
    await putFile(join(root, '.cursor', 'rules', 'ignored.md'));
    await putFile(join(ctx.cwd, '.cursor', 'rules', 'pkg.mdc'));
    await putFile(join(ctx.home, '.cursor', 'rules', 'mine.mdc'));
    const tool = toolOf(await scan(ctx, [cursor]), 'cursor');
    assert.deepEqual(scoped(tool, 'mcp'), ['rootServer:project']);
    assert.deepEqual(scoped(tool, 'hook'), ['stop:project']);
    assert.deepEqual(scoped(tool, 'skill'), ['deploy:project']);
    assert.deepEqual(scoped(tool, 'config'), [
      '.cursorrules:project',
      'AGENTS.md:project',
      'CLAUDE.md:project',
      'hooks.json:project',
      'mcp.json:project',
      'mine.mdc:user',
      'pkg.mdc:project',
      'style.mdc:project',
    ]);
  }));

test('Grok Build desktop reads the hooks an administrator sets', async () =>
  fixture(async ctx => {
    // /etc/cursor and /Library elsewhere cannot be created in a test.
    ctx.platform = 'win32';
    ctx.env.ProgramData = join(ctx.home, 'ProgramData');
    await putFile(join(ctx.env.ProgramData, 'Cursor', 'hooks.json'), { hooks: { sessionStart: [] } });
    assert.deepEqual(scoped(toolOf(await scan(ctx, [cursor]), 'cursor'), 'hook'), ['sessionStart:system']);
  }));

test('The Grok Build agent CLI reads the repository root MCP file and marks servers turned off for the project', async () =>
  fixture(async ctx => {
    const root = join(ctx.cwd, 'My repo__x.y');
    ctx.cwd = join(root, 'pkg');
    await mkdir(join(root, '.git'), { recursive: true });
    await putFile(join(ctx.home, '.cursor', 'cli-config.json'), {});
    await putFile(join(ctx.home, '.cursor', 'mcp.json'), { mcpServers: { userServer: {} } });
    await putFile(join(root, '.cursor', 'mcp.json'), { mcpServers: { a: {}, b: {} } });
    await putFile(join(ctx.cwd, '.cursor', 'mcp.json'), { mcpServers: { notRead: {} } });
    const folder = root.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
    assert.ok(folder.endsWith('-My-repo-x-y'));
    const list = join(ctx.home, '.cursor', 'projects', folder, 'mcp-disabled.json');
    await putFile(list, '["b","userServer",7]');
    const tool = toolOf(await scan(ctx, [cursorAgent]), 'cursor-agent');
    assert.deepEqual(states(tool, 'mcp'), ['a', 'b (off)', 'userServer (off)']);
    await putFile(list, '{');
    const broken = await scan(ctx, [cursorAgent]);
    assert.deepEqual(states(toolOf(broken, 'cursor-agent'), 'mcp'), ['a', 'b', 'userServer']);
    assert.ok(broken.findings.some(f => f.code === 'malformed-config' && f.toolIds?.includes('cursor-agent')));
  }));

test('The Grok Build agent CLI follows its config folder overrides', async () =>
  fixture(async ctx => {
    const found = async (env: NodeJS.ProcessEnv) =>
      (await scan({ ...ctx, env: { PATH: '', ...env } }, [cursorAgent])).tools.flatMap(tool =>
        tool.evidence.map(e => relative(ctx.home, e.path)),
      );
    const file = 'cli-config.json';
    await putFile(join(ctx.home, 'xdg', 'cursor', file), {});
    await putFile(join(ctx.home, 'moved', file), {});
    const XDG_CONFIG_HOME = join(ctx.home, 'xdg');
    assert.deepEqual(await found({ XDG_CONFIG_HOME: 'relative' }), []);
    assert.deepEqual(await found({ XDG_CONFIG_HOME }), [join('xdg', 'cursor', file)]);
    assert.deepEqual(await found({ XDG_CONFIG_HOME, CURSOR_CONFIG_DIR: join(ctx.home, 'moved') }), [join('moved', file)]);
  }));

// An executable file, and a link to it (or to any raw target).
async function putProgram(path: string) {
  await putFile(path, '#!/bin/sh\nexit 4\n');
  await chmod(path, 0o755);
}
async function putLink(target: string, path: string) {
  await mkdir(dirname(path), { recursive: true });
  await symlink(target, path);
}

test('The Grok Build agent CLI reports its version from the launcher link', async () =>
  fixture(async ctx => {
    const program = join(ctx.home, '.local', 'share', 'cursor-agent', 'versions', '2026.12.23-045d656', 'cursor-agent');
    await putProgram(program);
    await putLink(program, join(ctx.home, '.local', 'bin', 'cursor-agent'));
    const tool = toolOf(await scan(ctx, [cursorAgent, grok]), 'cursor-agent');
    assert.deepEqual([tool.installed, tool.version, tool.installSources], [true, '2026.12.23-045d656', ['native-installer']]);
  }));

test('The unified Grok Build installer counts as the Grok Build CLI, not the old Cursor CLI', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, '.local', 'bin');
    const grokBin = join(ctx.home, '.grok', 'bin');
    ctx.env.PATH = bin;
    await putProgram(join(ctx.home, '.grok', 'downloads', 'agent-host-2.0.25-macos-aarch64'));
    await putLink('../downloads/agent-host-2.0.25-macos-aarch64', join(grokBin, 'agent-host'));
    await putLink('agent-host', join(grokBin, 'grok'));
    await putLink(join(grokBin, 'agent-host'), join(bin, 'agent-host'));
    await putLink(join(grokBin, 'grok'), join(bin, 'grok'));
    await putLink('agent-host', join(bin, 'cursor-agent'));
    const { tools } = await scan(ctx, [cursorAgent, grok]);
    assert.deepEqual(
      tools.map(t => [t.id, t.installed, t.version, t.installSources]),
      [['grok', true, '2.0.25', ['native-installer']]],
    );
  }));

test('The Grok Build CLI marks servers, skills and plugins that its config turns off', async () =>
  fixture(async ctx => {
    const user = join(ctx.home, '.grok');
    await putFile(
      join(user, 'config.toml'),
      [
        'disabled_mcp_servers = ["listed", "fromCursor"]',
        '[mcp_servers.on]\ncommand = "x"',
        '[mcp_servers.off]\ncommand = "x"\nenabled = false',
        '[mcp_servers.listed]\ncommand = "x"',
        '[skills]\ndisabled = ["wip"]',
        '[plugins]\nenabled = ["mine", "user/a1b2/both", "installed"]\ndisabled = ["both"]',
      ].join('\n'),
    );
    await putFile(join(ctx.home, '.cursor', 'mcp.json'), { mcpServers: { fromCursor: {} } });
    for (const skill of ['wip', 'ready']) await putFile(join(user, 'skills', skill, 'SKILL.md'));
    for (const plugin of ['mine', 'both', 'copied', 'marketplaces']) await mkdir(join(user, 'plugins', plugin), { recursive: true });
    await putFile(join(user, 'plugins', 'known_marketplaces.json'), {});
    // A repository turns on its own plugins only.
    await putFile(join(ctx.cwd, '.grok', 'config.toml'), '[plugins]\nenabled = ["team", "copied"]\n');
    await mkdir(join(ctx.cwd, '.grok', 'plugins', 'team'), { recursive: true });
    const tool = toolOf(await scan(ctx, [grok]), 'grok');
    assert.deepEqual(states(tool, 'mcp'), ['fromCursor (off)', 'listed (off)', 'off (off)', 'on']);
    assert.deepEqual(states(tool, 'skill'), ['ready', 'wip (off)']);
    assert.deepEqual(states(tool, 'plugin'), ['both (off)', 'copied (off)', 'installed', 'mine', 'team']);
  }));

test('The Grok Build CLI lists hook events, rules and instructions up to the repository root', async () =>
  fixture(async ctx => {
    const root = ctx.cwd;
    const user = join(ctx.home, '.grok');
    ctx.cwd = join(root, 'pkg');
    await mkdir(join(root, '.git'));
    await mkdir(ctx.cwd);
    await putFile(join(root, 'AGENTS.md'));
    assert.deepEqual((await scan(ctx, [grok])).tools, []);
    await putFile(join(user, 'hooks', 'audit.json'), { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'secret-command' }] }] } });
    await putFile(join(user, 'hooks', 'audit.sh'));
    await putFile(join(user, 'config.toml'), '[[hooks.PreToolUse]]\nmatcher = "Bash"\n');
    await putFile(join(user, 'managed_config.toml'), '[mcp_servers.company]\ncommand = "x"\n');
    await putFile(join(user, 'AGENTS.md'));
    await putFile(join(user, 'rules', 'mine.md'));
    // Hooks in a project config.toml are not read by Grok.
    await putFile(join(root, '.grok', 'config.toml'), '[mcp_servers.team]\ncommand = "x"\n[[hooks.Notification]]\n');
    await putFile(join(root, '.grok', 'hooks', 'team.json'), { hooks: { SessionStart: [] } });
    await putFile(join(root, '.grok', 'rules', 'team.md'));
    await putFile(join(root, '.grok', 'rules', 'notes.txt'));
    await putFile(join(root, '.grok', 'skills', 'deploy', 'SKILL.md'));
    await putFile(join(root, '.cursor', 'mcp.json'), { mcpServers: { cursorRoot: {} } });
    const report = await scan(ctx, [grok]);
    const tool = toolOf(report, 'grok');
    assert.deepEqual(scoped(tool, 'hook'), ['PreToolUse:user', 'SessionStart:project', 'Stop:user']);
    assert.deepEqual(scoped(tool, 'mcp'), ['company:user', 'cursorRoot:project', 'team:project']);
    assert.deepEqual(scoped(tool, 'skill'), ['deploy:project']);
    assert.deepEqual(scoped(tool, 'config'), [
      'AGENTS.md:project',
      'AGENTS.md:user',
      'audit.json:user',
      'config.toml:project',
      'config.toml:user',
      'managed_config.toml:user',
      'mcp.json:project',
      'mine.md:user',
      'team.json:project',
      'team.md:project',
    ]);
    assert.ok(!JSON.stringify(report).includes('secret-command'));
  }));

test("The Warp Agent CLI's own MCP servers are listed", async () =>
  fixture(async ctx => {
    await putFile(join(ctx.home, '.config', 'warp-terminal', 'cli', '.mcp.json'), { mcpServers: { cliServer: {} } });
    assert.deepEqual(scoped(toolOf(await scan(ctx, [warp]), 'warp'), 'mcp'), ['cliServer:user']);
  }));

test('A Grok Build CLI hook file named plugin.json is not a plugin', async () =>
  fixture(async ctx => {
    await putFile(join(ctx.home, '.grok', 'hooks', 'plugin.json'), { hooks: { Stop: [] } });
    await putFile(join(ctx.home, '.grok', 'hooks', 'review-plugin.json'), { name: 'review', hooks: { SessionStart: [] } });
    const tool = toolOf(await scan(ctx, [grok]), 'grok');
    assert.deepEqual(states(tool, 'plugin'), []);
    assert.deepEqual(states(tool, 'hook'), ['SessionStart', 'Stop']);
  }));

test('Claude Code lists .claude/AGENTS.md like AGENTS.md', async () =>
  fixture(async ctx => {
    await putFile(join(ctx.home, '.claude', 'settings.json'), {});
    await putFile(join(ctx.cwd, '.claude', 'AGENTS.md'));
    const instructions = async () =>
      states(toolOf(await scan(ctx, [claude]), 'claude-code'), 'config').filter(name => name.endsWith('.md'));
    assert.deepEqual(await instructions(), ['AGENTS.md']);
    await putFile(join(ctx.cwd, 'CLAUDE.md'));
    assert.deepEqual(await instructions(), ['CLAUDE.md']);
  }));

test('Claude Code managed settings that cannot be listed are reported', async () =>
  fixture(async ctx => {
    ctx.platform = 'win32';
    ctx.env.ProgramFiles = join(ctx.home, 'Program Files');
    const parts = join(ctx.env.ProgramFiles, 'ClaudeCode', 'managed-settings.d');
    const { fs } = ctx;
    ctx.fs = { ...fs, list: async path => (path === parts ? { error: 'unreadable' } : fs.list(path)) };
    const { findings } = await scan(ctx, [claude]);
    assert.deepEqual(
      findings.map(f => [f.code, f.path]),
      [['unreadable-directory', parts]],
    );
  }));

test('Devin lists hook events from its config files, and its hooks.v1.json without a wrapper key', async () =>
  fixture(async ctx => {
    const entry = [{ hooks: [{ type: 'command', command: 'secret-command' }] }];
    await putFile(join(ctx.home, '.config', 'devin', 'config.json'), { hooks: { Stop: entry, Unknown: entry }, theme_mode: 'dark' });
    const project = join(ctx.cwd, '.devin');
    await putFile(join(project, 'config.json'), { hooks: { PreToolUse: entry } });
    await putFile(join(project, 'config.local.json'), { hooks: { SessionTitle: entry } });
    await putFile(join(project, 'hooks.v1.json'), { SessionStart: entry, PostCompaction: entry, Unknown: entry });
    // Devin Desktop runs the same agent, so once shown by its own files it lists the same hooks.
    await mkdir(join(ctx.home, '.devin', 'extensions'), { recursive: true });
    const report = await scan(ctx, [windsurf, devin]);
    for (const id of ['devin', 'windsurf']) {
      const tool = toolOf(report, id);
      const expected = ['PostCompaction:project', 'PreToolUse:project', 'SessionStart:project', 'SessionTitle:project', 'Stop:user'];
      assert.deepEqual(scoped(tool, 'hook'), expected, id);
      assert.ok(tool.capabilities.includes('hooks'));
    }
    assert.equal(JSON.stringify(report).includes('secret-command'), false);
  }));

test('Devin marks MCP servers with `disabled: true` as off', async () =>
  fixture(async ctx => {
    const server = (disabled?: unknown) => ({ command: 'x', disabled });
    await putFile(join(ctx.home, '.codeium', 'windsurf', 'mcp_config.json'), { mcpServers: { on: server(false), off: server(true) } });
    await putFile(join(ctx.home, '.config', 'devin', 'mcp_config.json'), { mcpServers: { cliOff: server(true), cliOn: server() } });
    const report = await scan(ctx, [windsurf, devin]);
    for (const id of ['devin', 'windsurf'])
      assert.deepEqual(states(toolOf(report, id), 'mcp'), ['cliOff (off)', 'cliOn', 'off (off)', 'on'], id);
  }));

test('Devin Desktop lists the user files its agent shares with the Devin CLI', async () =>
  fixture(async ctx => {
    // On Linux the desktop app's data folder is ~/.config/Devin, the same folder as the CLI's on a case-insensitive disk.
    ctx.platform = 'win32';
    const user = join(ctx.home, '.config', 'devin');
    await putFile(join(user, 'skills', 'global', 'SKILL.md'));
    for (const name of ['AGENTS.md', 'AGENTS.local.md', 'AGENT.md', '.windsurfrules']) await putFile(join(user, name));
    await putFile(join(ctx.home, '.devin', 'global_rules.md'));
    await putFile(join(ctx.home, '.devin', 'rules', 'mine.md'));
    // Devin reads only .md files from a rules folder.
    await putFile(join(ctx.home, '.devin', 'rules', 'notes.txt'));
    // They belong to the CLI, so on their own they do not show Devin Desktop.
    assert.deepEqual(toolStates((await scan(ctx, [windsurf, devin])).tools), [['devin', false, true]]);
    await mkdir(join(ctx.home, '.devin', 'extensions'), { recursive: true });
    const report = await scan(ctx, [windsurf, devin]);
    const files = [
      '.windsurfrules:user',
      'AGENT.md:user',
      'AGENTS.local.md:user',
      'AGENTS.md:user',
      'global_rules.md:user',
      'mine.md:user',
    ];
    for (const id of ['devin', 'windsurf']) {
      assert.deepEqual(scoped(toolOf(report, id), 'config'), files, id);
      assert.deepEqual(scoped(toolOf(report, id), 'skill'), ['global:user'], id);
    }
  }));

test('Devin project files are found at each level up to the repository root', async () =>
  fromSubfolder(async ({ put, found }) => {
    const both = [
      '.devin/config.json',
      '.devin/config.local.json',
      '.devin/hooks.v1.json',
      '.devin/mcp_config.json',
      '.devin/mcp_config.local.json',
      '.devin/global_rules.md',
      'packages/web/AGENTS.md',
      'AGENTS.local.md',
      'AGENT.md',
    ];
    const windsurfFiles = ['.windsurfrules', 'packages/.windsurf/global_rules.md'];
    const folders = ['.devin/skills', '.devin/rules', '.windsurf/skills', 'packages/.windsurf/rules'];
    await put('../.devin/config.json');
    for (const file of both) await put(file);
    for (const folder of folders.slice(0, 2)) await put(`${folder}/x/SKILL.md`);
    // Files both products read show neither.
    assert.deepEqual([await found(devin), await found(windsurf)], [[], []]);
    for (const file of windsurfFiles) await put(file);
    for (const folder of folders.slice(2)) await put(`${folder}/x/SKILL.md`);
    await put('.codeium/skills/x/SKILL.md');
    const expected = [...both, ...windsurfFiles, ...folders];
    assert.deepEqual((await found(windsurf)).sort(), expected.sort());
    // Devin Desktop's files do not show the CLI; its own user configuration does.
    assert.deepEqual(await found(devin), []);
    const user = '../home/.config/devin/config.json';
    await put(user);
    assert.deepEqual((await found(devin)).sort(), [...expected, '.codeium/skills', user].sort());
  }));

test('Devin rules in the home folder are listed once when the scan runs there', async () =>
  fixture(async ctx => {
    await putFile(join(ctx.home, '.devin', 'rules', 'mine.md'));
    await putFile(join(ctx.home, '.devin', 'global_rules.md'));
    await mkdir(join(ctx.home, '.devin', 'extensions'));
    const report = await scan({ ...ctx, cwd: ctx.home }, [windsurf, devin]);
    for (const id of ['devin', 'windsurf'])
      assert.deepEqual(scoped(toolOf(report, id), 'config'), ['global_rules.md:user', 'mine.md:user'], id);
  }));

test("An administrator's Devin system.json is listed under a Devin product already found", async () =>
  fixture(async ctx => {
    ctx.platform = 'win32';
    ctx.env.ProgramData = join(ctx.home, 'ProgramData');
    await putFile(join(ctx.env.ProgramData, 'Devin', 'system.json'), { account_id: 'secret-account' });
    assert.deepEqual((await scan(ctx, [windsurf, devin])).tools, []);
    await mkdir(join(ctx.home, '.devin', 'extensions'), { recursive: true });
    await putFile(join(ctx.home, '.devin', 'global_rules.md'));
    const report = await scan(ctx, [windsurf, devin]);
    for (const id of ['devin', 'windsurf']) assert.ok(scoped(toolOf(report, id), 'config').includes('system.json:system'), id);
    assert.equal(JSON.stringify(report).includes('secret-account'), false);
  }));

test("The Devin CLI's own installer is found off PATH, with its version", async () => {
  // An install made under an older folder name keeps a launcher that goes through that name.
  for (const [folder, dataHome] of [['devin'], ['cognition'], ['devin', 'xdg']]) {
    await fixture(async ctx => {
      const data = dataHome ? join(ctx.home, dataHome) : join(ctx.home, '.local', 'share');
      if (dataHome) ctx.env.XDG_DATA_HOME = data;
      const versions = join(data, 'devin', 'cli', '_versions');
      await putProgram(join(versions, '3000.18.13', 'bin', 'devin'));
      await putLink('3000.18.13', join(versions, 'current'));
      if (folder !== 'devin') await putLink(join(data, 'devin'), join(data, folder));
      await putLink(join(data, folder, 'cli', '_versions', 'current', 'bin', 'devin'), join(ctx.home, '.local', 'bin', 'devin'));
      const tool = toolOf(await scan(ctx, [devin]), 'devin');
      assert.deepEqual([tool.installed, tool.version, tool.installSources], [true, '3000.18.13', ['native-installer']], folder);
    });
  }
  // A launcher that points elsewhere says nothing about the version.
  await fixture(async ctx => {
    const versions = join(ctx.home, '.local', 'share', 'devin', 'cli', '_versions');
    await putProgram(join(versions, '3000.18.13', 'bin', 'devin'));
    await putLink('3000.18.13', join(versions, 'current'));
    await putProgram(join(ctx.home, 'dev', 'devin'));
    await putLink(join(ctx.home, 'dev', 'devin'), join(ctx.home, '.local', 'bin', 'devin'));
    const tool = toolOf(await scan(ctx, [devin]), 'devin');
    assert.deepEqual([tool.installed, tool.version], [true, undefined]);
  });
});

const codesOf = (report: Report, code: string) => report.findings.filter(finding => finding.code === code);

test('A launcher link whose program is gone is a finding, and does not show its tool', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, '.codeium', 'windsurf', 'bin');
    const dev = join(ctx.home, 'bin');
    ctx.env.PATH = dev;
    await putLink('/gone/Windsurf.app/windsurf', join(bin, 'windsurf'));
    await putLink('/gone/fallow', join(dev, 'fallow'));
    // The Grok Build agent's `cursor` shim is not the desktop app's launcher, dead or not.
    await putLink('/gone/cursor', join(ctx.home, '.local', 'bin', 'cursor'));
    ctx.env.PATH = [dev, join(ctx.home, '.local', 'bin')].join(delimiter);
    const report = await scan(ctx, [windsurf, cursor, generic]);
    assert.deepEqual(report.tools, []);
    assert.deepEqual(
      codesOf(report, 'dead-launcher').map(f => [f.toolIds, f.severity, f.path]),
      [
        [['fallow'], 'warning', join(dev, 'fallow')],
        [['windsurf'], 'warning', join(bin, 'windsurf')],
      ],
    );
  }));

test('An MCP server that cannot start is a finding that never shows its command', async () =>
  fixture(async ctx => {
    const bin = join(ctx.home, 'bin');
    ctx.env.PATH = bin;
    await putProgram(join(bin, 'here'));
    await putLink(join(bin, 'here'), join(ctx.home, 'my tools', 'linked'));
    await putFile(join(bin, 'plain'));
    // This scan is of a Linux machine. On a Windows host its `C:\` paths are not absolute there, and no file lacks the
    // execute bit; the next test covers absolute Windows paths.
    const absolute = process.platform === 'win32' ? [] : ['path', 'plain'];
    const commands: Record<string, string> = { path: join(ctx.home, 'secret-path'), plain: join(bin, 'plain') };
    const missing = {
      empty: { command: ' ' },
      list: { command: [] },
      name: { command: 'secret-name' },
      ...Object.fromEntries(absolute.map(name => [name, { command: commands[name] }])),
    };
    const fine = {
      off: { command: 'secret-name', disabled: true },
      remote: { url: 'https://example.com' },
      both: { command: '', serverUrl: 'https://example.com' },
      onPath: { command: 'here' },
      link: { command: join(ctx.home, 'my tools', 'linked') },
      relative: { command: './secret-name' },
      variable: { command: `\${HOME}/secret-name` },
      home: { command: '~/secret-name' },
      line: { command: 'secret-name --flag' },
      fullLine: { command: `${join(bin, 'here')} --flag` },
      ownPath: { command: 'secret-name', env: { PATH: '/elsewhere' } },
      network: { command: '//server/share/secret-name' },
    };
    const path = join(ctx.home, '.codeium', 'windsurf', 'mcp_config.json');
    await putFile(path, { mcpServers: { ...missing, ...fine } });
    const report = await scan(ctx, [windsurf]);
    assert.deepEqual(
      codesOf(report, 'mcp-command-missing').map(f => [f.message, f.path, f.severity, f.kinds]),
      [
        ['MCP server "empty" has an empty command', path, 'warning', ['mcp']],
        ['MCP server "list" has an empty command', path, 'warning', ['mcp']],
        ['MCP server "name" cannot start: its program is not on the PATH of this scan', path, 'warning', ['mcp']],
        ...absolute.map(name => [
          `MCP server "${name}" cannot start: its program does not exist or cannot be run`,
          path,
          'warning',
          ['mcp'],
        ]),
      ],
    );
    assert.equal(JSON.stringify(report).includes('secret-'), false);
    // Without a PATH there is nowhere to look for a bare name.
    ctx.env.PATH = '';
    assert.equal(codesOf(await scan(ctx, [windsurf]), 'mcp-command-missing').length, 2 + absolute.length);
  }));

test('MCP programs are checked in each client format, and on Windows with its extensions', async () => {
  await fixture(async ctx => {
    ctx.env.PATH = join(ctx.home, 'bin');
    const count = async (adapter: Adapter) => codesOf(await scan(ctx, [adapter]), 'mcp-command-missing').length;
    await putFile(join(ctx.home, '.config', 'goose', 'config.yaml'), 'extensions:\n  a:\n    type: stdio\n    cmd: gone\n');
    assert.equal(await count(goose), 1);
    await putFile(join(ctx.home, '.config', 'opencode', 'opencode.json'), { mcp: { a: { type: 'local', command: ['gone', 'x'] } } });
    assert.equal(await count(opencode), 1);
    await putFile(join(ctx.home, '.config', 'Code', 'User', 'mcp.json'), { servers: { a: { command: 'gone' } } });
    assert.equal(await count(vscodeAdapter), 1);
  });
  await fixture(async ctx => {
    ctx.platform = 'win32';
    ctx.env.PATH = join(ctx.home, 'bin');
    await putProgram(join(ctx.home, 'bin', 'npx.cmd'));
    await putProgram(join(ctx.home, 'bin', 'python3.11.exe'));
    const servers = {
      bare: { command: 'npx' },
      dotted: { command: 'python3.11' },
      extension: { command: 'npx.cmd' },
      absolute: { command: join(ctx.home, 'bin', 'npx.cmd') },
      noExtension: { command: join(ctx.home, 'bin', 'npx') },
      share: { command: '\\\\server\\share\\x.exe' },
    };
    const missing = { gone: { command: 'gone.cmd' }, lost: { command: join(ctx.home, 'bin', 'lost.exe') } };
    await putFile(join(ctx.home, '.codeium', 'windsurf', 'mcp_config.json'), { mcpServers: { ...servers, ...missing } });
    const found = codesOf(await scan(ctx, [windsurf]), 'mcp-command-missing');
    assert.deepEqual(
      found.map(f => f.message),
      [
        'MCP server "gone" cannot start: its program is not on the PATH of this scan',
        'MCP server "lost" cannot start: its program does not exist or cannot be run',
      ],
    );
  });
});

test('MCP servers that other clients turn off are marked, and their programs are not checked', async () =>
  fixture(async ctx => {
    ctx.env.PATH = join(ctx.home, 'bin');
    const disabled = { on: { command: 'gone', disabled: false }, off: { command: 'gone', disabled: true } };
    const servers = { mcpServers: disabled };
    await putFile(join(ctx.home, '.config', 'crush', 'crush.json'), { mcp: disabled });
    await putFile(join(ctx.home, '.kiro', 'settings', 'mcp.json'), servers);
    await putFile(join(ctx.home, '.cline', 'data', 'settings', 'cline_mcp_settings.json'), servers);
    await putFile(join(ctx.home, '.gemini', 'antigravity', 'mcp_config.json'), servers);
    await putFile(join(ctx.home, '.gemini', 'settings.json'), {
      mcp: { excluded: ['off'] },
      mcpServers: { on: { command: 'gone' }, off: { command: 'gone' } },
    });
    const gooseConfig = 'extensions:\n  on:\n    cmd: gone\n    enabled: true\n  off:\n    cmd: gone\n    enabled: false\n';
    await putFile(join(ctx.home, '.config', 'goose', 'config.yaml'), gooseConfig);
    for (const adapter of [crush, kiro, cline, antigravityApp, gemini, goose]) {
      const report = await scan(ctx, [adapter]);
      assert.deepEqual(states(report.tools[0], 'mcp'), ['off (off)', 'on'], adapter.id);
      assert.equal(codesOf(report, 'mcp-command-missing').length, 1, adapter.id);
    }
  }));

test('A scan reports a tool, a plugin and a skill that are there twice', async () =>
  fixture(async ctx => {
    const [first, second] = [join(ctx.home, 'first'), join(ctx.home, 'second')];
    ctx.env.PATH = [`${first}/`, second].join(delimiter);
    for (const dir of [first, second]) await putProgram(join(dir, 'claude'));
    const packaged = (id: string, version: string): Adapter => ({
      id,
      async scan() {
        const tool = { id: 'claude-code', name: 'Claude Code', category: 'agent' as const, installed: true, footprint: false };
        return { tools: [{ ...tool, version, evidence: [], components: [], capabilities: [], installSources: [id] }], findings: [] };
      },
    });
    await putFile(join(ctx.home, '.claude', 'settings.json'), {
      enabledPlugins: { 'a@one': true, 'a@two': true, 'b@one': true, 'b@two': true },
    });
    // Turned off for this project, so only one `b` is on.
    await putFile(join(ctx.cwd, '.claude', 'settings.json'), { enabledPlugins: { 'b@one': false } });
    for (const root of [ctx.home, ctx.cwd]) await putFile(join(root, '.claude', 'skills', 'twice', 'SKILL.md'));
    const report = await scan(ctx, [claude, packaged('npm', '1.0.0'), packaged('pnpm', '2.0.0')]);
    assert.deepEqual(report.findings.map(f => [f.code, f.message, f.path]).sort(), [
      ['duplicate-install', 'Installed with npm and pnpm, in different versions; this launcher comes first on PATH', join(first, 'claude')],
      ['duplicate-plugin', 'Plugin "a" is on more than once: a@one, a@two', undefined],
      ['duplicate-skill', '1 skill is in more than one folder: twice', undefined],
    ]);
  }));

test('Project .devin files alone show neither Devin product', async () =>
  fixture(async ctx => {
    ctx.env.PATH = join(ctx.home, 'bin');
    const project = join(ctx.cwd, '.devin');
    await putFile(join(project, 'config.json'), { mcpServers: { shared: {} } });
    await putFile(join(project, 'config.local.json'), {});
    await putFile(join(project, 'hooks.v1.json'), {});
    await mkdir(join(project, 'agents'));
    assert.deepEqual((await scan(ctx, [devin, windsurf])).tools, []);
    // Once the CLI is found, it lists them.
    await putProgram(join(ctx.home, 'bin', 'devin'));
    const [tool, ...others] = (await scan(ctx, [devin, windsurf])).tools;
    assert.deepEqual([tool.id, others], ['devin', []]);
    assert.deepEqual(states(tool, 'mcp'), ['shared']);
    const paths = tool.evidence.map(item => item.path);
    for (const name of ['config.json', 'config.local.json', 'hooks.v1.json', 'agents']) {
      assert.equal(paths.filter(path => path === join(project, name)).length, 1, name);
    }
  }));

test('A Windows program relative to a drive is not looked up on PATH', async () =>
  fixture(async ctx => {
    await mkdir(join(ctx.home, 'bin'));
    const windows = { ...ctx, platform: 'win32' as const, env: { PATH: join(ctx.home, 'bin') } };
    const servers = { drive: { command: 'C:server.exe' }, bare: { command: 'server.exe' } };
    await putFile(join(ctx.home, '.codeium', 'windsurf', 'mcp_config.json'), { mcpServers: servers });
    const found = codesOf(await scan(windows, [windsurf]), 'mcp-command-missing');
    assert.deepEqual(
      found.map(f => f.message.split('"')[1]),
      ['bare'],
    );
  }));
