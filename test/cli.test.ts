import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { type CliIo, fitStatusLine, run } from '../src/cli.js';
import { createReadonlyFs } from '../src/fs.js';
import type { ScanContext } from '../src/model.js';
import { renderTerminal } from '../src/render/terminal.js';
import { focusFlags } from '../src/view.js';
import { makeTempDir } from './helpers.js';

function io(): { io: CliIo; output: string[]; errors: string[]; files: { path: string; text: string }[] } {
  const output: string[] = [],
    errors: string[] = [],
    files: { path: string; text: string }[] = [];
  const context = {
    home: '/empty',
    cwd: '/work',
    platform: 'linux',
    env: { PATH: '' },
    fs: {
      async stat() {
        return {};
      },
      async readText() {
        return {};
      },
      async list() {
        return {};
      },
      async links() {
        return {};
      },
      async readLink() {
        return {};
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
  } as ScanContext;
  return {
    output,
    errors,
    files,
    io: {
      context,
      stdout: text => output.push(text),
      stderr: text => errors.push(text),
      writeFile: async (path, text) => {
        files.push({ path, text });
      },
    },
  };
}

// Runs the CLI in this process on real files under `home` and `cwd`, with no package managers: calling the real ones
// takes seconds per run and makes the report depend on what the machine has installed.
async function runOnFiles(args: string[], home: string, cwd: string, env: NodeJS.ProcessEnv) {
  const fixture = io();
  const context = fixture.io.context as ScanContext;
  fixture.io.context = { ...context, home, cwd, platform: process.platform, env, fs: createReadonlyFs() };
  const status = await run(args, fixture.io);
  return { status, stdout: fixture.output.join(''), stderr: fixture.errors.join('') };
}

test('output writes a single requested file without stdout contamination', async () => {
  const fixture = io();
  assert.equal(await run(['--format', 'md', '--output', 'report.md'], fixture.io), 0);
  assert.equal(fixture.output.length, 0);
  assert.equal(fixture.files.length, 1);
  assert.equal(fixture.files[0].path, 'report.md');
  assert.match(fixture.files[0].text, /# Agent Rolecall/);
});

test('a scanning line is shown during the scan and erased before the report prints', async () => {
  const fixture = io();
  const events: string[] = [];
  fixture.io.progress = text => events.push(`progress:${text}`);
  const stdout = fixture.io.stdout;
  fixture.io.stdout = text => {
    events.push('stdout');
    stdout(text);
  };
  assert.equal(await run([], fixture.io), 0);
  assert.deepEqual(events, ["progress:Roll call: checking who's here in ~ and /work...", 'progress:', 'stdout']);

  // Home is shortened to ~, and only named once when it is the current directory.
  events.length = 0;
  (fixture.io.context as ScanContext).home = '/work';
  await run([], fixture.io);
  assert.equal(events[0], "progress:Roll call: checking who's here in ~...");
  events.length = 0;
  (fixture.io.context as ScanContext).cwd = '/work/repo';
  await run([], fixture.io);
  assert.equal(events[0], "progress:Roll call: checking who's here in ~ and ~/repo...");

  // Help and usage errors do not scan, so they show no scanning line.
  events.length = 0;
  await run(['--help'], fixture.io);
  await run(['--bogus'], fixture.io);
  assert.ok(events.every(event => !event.startsWith('progress')));
});

test('the status line is cut to fit the terminal and never wraps', () => {
  const line = "Roll call: checking who's here in ~ and ~/code/agent-rolecall...";
  assert.equal(fitStatusLine(line), line);
  assert.equal(fitStatusLine(line, 80), line);
  assert.equal(fitStatusLine(line, 20), 'Roll call: check...');
  for (const columns of [1, 3, 7]) assert.equal(fitStatusLine(line, columns), '');
  // Wide characters take two cells: 'in ~/文档/项目' must not fill more than columns - 1 cells.
  const wide = fitStatusLine('in ~/文档/项目/文档/项目', 16);
  const cells = [...wide].reduce((sum, ch) => sum + ((ch.codePointAt(0) ?? 0) < 0x80 ? 1 : 2), 0);
  assert.ok(cells < 16, `${wide} uses ${cells} cells`);
  assert.ok(wide.endsWith('...'));
  // A newline or tab in a folder name must not break the line.
  assert.equal(fitStatusLine('in ~/a\nb\tc\u001b[2J', 80), 'in ~/a?b?c?[2J');
  assert.equal(fitStatusLine('in ~/a\nb'), 'in ~/a?b');
});

test('the bin shows no scanning line when stderr is not a terminal', () => {
  const result = spawnSync(process.execPath, [resolve('bin/agent-rolecall.mjs'), '--format', 'json'], { encoding: 'utf8' });
  assert.equal(result.stderr.includes('Roll call'), false);
  assert.doesNotThrow(() => JSON.parse(result.stdout));
});

test('unknown flags fail usage, help and version do not scan', async () => {
  const fixture = io();
  assert.equal(await run(['--bogus'], fixture.io), 2);
  assert.ok(fixture.errors[0].includes('Usage'));
  assert.ok(fixture.errors[0].includes('Unknown option: --bogus'));
  const missing = io();
  assert.equal(await run(['--output'], missing.io), 2);
  assert.ok(missing.errors[0].includes('--output requires a PATH'));
  const badFormat = io();
  assert.equal(await run(['--format', 'pdf'], badFormat.io), 2);
  assert.ok(badFormat.errors[0].includes('--format requires one of terminal, json, md, html'));
  const help = io();
  help.io.context = undefined;
  assert.equal(await run(['--help'], help.io), 0);
  assert.ok(help.output[0].includes('--format'));
  assert.equal(await run(['--version'], help.io), 0);
});

test('--version matches the package.json version', async () => {
  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
  const fixture = io();
  assert.equal(await run(['--version'], fixture.io), 0);
  assert.equal(fixture.output.join('').trim(), pkg.version);
});

test('ordinary adapter findings do not make partial scans fail', async () => {
  const fixture = io();
  assert.equal(await run(['--format', 'json'], fixture.io), 0);
  assert.equal(JSON.parse(fixture.output[0]).schemaVersion, 1);
  assert.ok(JSON.parse(fixture.output[0]).findings.some((f: { code: string }) => f.code === 'package-source-unavailable'));
});

test('global detector failure preserves a report but returns nonzero', async () => {
  const fixture = io();
  const fail = async (): Promise<never> => {
    throw new Error('broken');
  };
  const context = fixture.io.context;
  assert.ok(context);
  context.fs = { stat: fail, readText: fail, list: fail, links: fail, readLink: fail, findOnPath: fail, deadLinks: fail };
  context.probe = { run: fail };
  assert.equal(await run(['--format', 'json'], fixture.io), 1);
  assert.ok(JSON.parse(fixture.output[0]).findings.some((finding: { code: string }) => finding.code === 'scan-incomplete'));
});

test('published binary invokes the CLI help without a scan', () => {
  const result = spawnSync(process.execPath, ['bin/agent-rolecall.mjs', '--help'], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage: agent-rolecall/);
});

test('published binary exits cleanly when stdout reports EPIPE', () => {
  const script = [
    "process.argv = [process.execPath, 'agent-rolecall', '--help'];",
    "process.stdout.write = () => { const error = Object.assign(new Error('pipe closed'), { code: 'EPIPE' }); process.stdout.emit('error', error); return false; };",
    "await import('./bin/agent-rolecall.mjs');",
  ].join('\n');
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('synthetic home and project render all formats without Claude, OpenCode or fx config secrets', async () => {
  const root = await makeTempDir('inventory-e2e-');
  try {
    const home = join(root, 'home'),
      cwd = join(root, 'project');
    await mkdir(join(home, '.claude'), { recursive: true });
    await mkdir(join(home, '.config', 'opencode'), { recursive: true });
    await mkdir(cwd);
    await writeFile(
      join(home, '.claude', 'settings.json'),
      JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ command: 'echo seeded-secret-123' }] }] } }),
    );
    await writeFile(
      join(home, '.config', 'opencode', 'opencode.json'),
      JSON.stringify({ plugin: ['git+https://CANARY@example.invalid/repo', 'https://example.invalid/?access_token=CANARY'] }),
    );
    await writeFile(join(cwd, '.fx.json'), JSON.stringify({ token: 'fx-secret-456' }));
    const bin = resolve('bin/agent-rolecall.mjs');
    for (const format of ['terminal', 'json', 'md', 'html']) {
      const env = { HOME: home, USERPROFILE: home, PATH: '' };
      // JSON goes through the published binary, with the real package managers; the other formats run in this process.
      const result =
        format === 'json'
          ? spawnSync(process.execPath, [bin, '--format', format], { cwd, env, encoding: 'utf8' })
          : await runOnFiles(['--format', format], home, cwd, env);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.includes('seeded-secret-123'), false);
      assert.equal(result.stdout.includes('CANARY'), false);
      assert.equal(result.stdout.includes('fx-secret-456'), false, `fx secret leaked in ${format}`);
      if (format === 'json') {
        const report = JSON.parse(result.stdout);
        assert.equal(report.tools.find((tool: { id: string }) => tool.id === 'claude-code')?.footprint, true);
        assert.equal(report.tools.find((tool: { id: string }) => tool.id === 'fx')?.footprint, true);
      } else if (format === 'md') assert.match(result.stdout, /## Components/);
      else if (format === 'html') {
        assert.match(result.stdout, /<!doctype html>/);
        assert.equal(result.stdout.includes('<script src='), false);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('MCP components render across formats and terminal scopes, profiles, sorting and wrapping', async () => {
  const root = await makeTempDir('inventory-mcp-output-');
  try {
    const home = join(root, 'home');
    const cwd = join(root, 'project');
    let vscodeBase: string;
    const platformEnv: NodeJS.ProcessEnv = {};
    if (process.platform === 'darwin') vscodeBase = join(home, 'Library', 'Application Support');
    else if (process.platform === 'win32') {
      vscodeBase = join(home, 'AppData', 'Roaming');
      platformEnv.APPDATA = vscodeBase;
    } else if (process.platform === 'linux') {
      vscodeBase = join(home, '.config');
      platformEnv.XDG_CONFIG_HOME = vscodeBase;
    } else throw new Error(`unsupported test platform: ${process.platform}`);
    const vscode = join(vscodeBase, 'Code', 'User');
    const env = { ...platformEnv, HOME: home, USERPROFILE: home, PATH: '' };
    await mkdir(join(vscode, 'profiles', 'profile-id'), { recursive: true });
    await mkdir(join(cwd, '.vscode'), { recursive: true });
    await writeFile(join(vscode, 'mcp.json'), JSON.stringify({ servers: { 'zeta-mcp': {}, 'alpha-mcp': {} } }));
    await writeFile(join(vscode, 'profiles', 'profile-id', 'mcp.json'), JSON.stringify({ servers: { 'profile-mcp': {} } }));
    await writeFile(join(cwd, '.vscode', 'mcp.json'), JSON.stringify({ servers: { 'project-mcp': {} } }));

    let jsonOutput = '';
    for (const format of ['terminal', 'json', 'md', 'html']) {
      const result = await runOnFiles(['--format', format], home, cwd, env);
      assert.equal(result.status, 0, result.stderr);
      for (const name of ['alpha-mcp', 'zeta-mcp', 'profile-mcp', 'project-mcp']) {
        assert.ok(result.stdout.includes(name), `${name} missing from ${format}`);
      }
      if (format === 'terminal') {
        assert.match(result.stdout, /MCP {7}user \(default\): alpha-mcp, zeta-mcp\n/);
        assert.match(result.stdout, /\n {16}user \(profile-id\): profile-mcp\n/);
        assert.match(result.stdout, /\n {16}project: project-mcp\n/);
      }
      if (format === 'json') jsonOutput = result.stdout;
    }
    assert.ok(jsonOutput);
    const wrapped = renderTerminal(JSON.parse(jsonOutput), false, 50);
    assert.match(wrapped, /MCP {7}user \(default\): alpha-mcp,\n {32}zeta-mcp/);

    const skills = await runOnFiles(['--skills'], home, cwd, env);
    assert.equal(skills.status, 0, skills.stderr);
    assert.match(skills.stdout, /\nSkills\n/);
    assert.doesNotMatch(skills.stdout, /alpha-mcp|zeta-mcp|profile-mcp|project-mcp/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('CLI reports fx project configuration as a distinct agent', async () => {
  const fixture = io();
  const root = await makeTempDir('inventory-fx-cli-');
  try {
    const home = join(root, 'home'),
      cwd = join(root, 'work');
    await mkdir(home);
    await mkdir(cwd);
    await writeFile(join(cwd, '.fx.json'), '{}');
    fixture.io.context = {
      ...(fixture.io.context as NonNullable<typeof fixture.io.context>),
      home,
      cwd,
      fs: (await import('../src/fs.js')).createReadonlyFs(),
    };
    assert.equal(await run(['--format', 'json'], fixture.io), 0);
    const report = JSON.parse(fixture.output[0]);
    assert.equal(report.tools.find((tool: { id: string }) => tool.id === 'fx')?.footprint, true);
    assert.equal(
      report.tools.some((tool: { id: string }) => tool.id === 'crush'),
      false,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('--skills is accepted and adds a Skills section', async () => {
  const out: string[] = [];
  const code = await run(['--skills'], {
    stdout: t => out.push(t),
    stderr() {},
    async writeFile() {},
    context: {
      home: '/h',
      cwd: '/w',
      platform: 'linux',
      env: {},
      fs: {
        async stat() {
          return {};
        },
        async readText() {
          return {};
        },
        async list() {
          return {};
        },
        async links() {
          return {};
        },
        async readLink() {
          return {};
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
    },
  });
  assert.equal(code, 0);
  assert.match(out.join(''), /\nSkills\n- None detected\n/);
  assert.doesNotMatch(out.join(''), /Agents|Developer tools/);
});

test('terminal output ends with a summary and accepts io.columns', async () => {
  const ctx = {
    home: '/h',
    cwd: '/w',
    platform: 'linux' as const,
    env: {},
    fs: {
      async stat() {
        return {};
      },
      async readText() {
        return {};
      },
      async list() {
        return {};
      },
      async links() {
        return {};
      },
      async readLink() {
        return {};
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
        return { stdout: '', error: 'unavailable' as const };
      },
    },
  };
  const out: string[] = [];
  const files: string[] = [];
  await run([], {
    stdout: t => out.push(t),
    stderr() {},
    async writeFile(_p, t) {
      files.push(t);
    },
    context: ctx,
    columns: 20,
  });
  assert.match(out.join(''), /Summary: 0 agents, 0 developer tools, \d+ findings?.*\n$/);
  await run(['--output', 'x.txt'], {
    stdout() {},
    stderr() {},
    async writeFile(_p, t) {
      files.push(t);
    },
    context: ctx,
    columns: 20,
  });
  assert.match(files[0], /Agents: none detected/);
  // Colour is for an interactive stdout only: never in a file written with --output.
  const coloured: string[] = [];
  await run([], { stdout: t => coloured.push(t), stderr() {}, writeFile: async () => {}, context: ctx, color: true });
  assert.ok(coloured.join('').includes('\x1b['));
  await run(['--output', 'y.txt'], {
    stdout() {},
    stderr() {},
    async writeFile(_p, t) {
      files.push(t);
    },
    context: ctx,
    color: true,
  });
  assert.equal(files[1].includes('\x1b['), false);
});

test('--lsp is accepted and listed in usage', async () => {
  const help = io();
  assert.equal(await run(['--help'], help.io), 0);
  assert.match(help.output[0], /--lsp/);
  const lsp = io();
  assert.equal(await run(['--lsp'], lsp.io), 0);
});

async function lspFixture(check: (cli: (argv: string[]) => Promise<string>) => Promise<void>) {
  const root = await makeTempDir('inventory-lsp-cli-');
  try {
    const home = join(root, 'home'),
      cwd = join(root, 'work');
    await mkdir(join(home, '.config', 'opencode'), { recursive: true });
    await mkdir(join(cwd, '.kiro', 'settings'), { recursive: true });
    await writeFile(
      join(home, '.config', 'opencode', 'opencode.json'),
      JSON.stringify({ lsp: { gopls: { command: ['gopls'], env: { TOKEN: 'sk-secret' } } } }),
    );
    await writeFile(join(cwd, '.kiro', 'settings', 'lsp.json'), JSON.stringify({ languages: { typescript: {} } }));
    await check(async argv => {
      const fixture = io();
      fixture.io.context = {
        ...(fixture.io.context as NonNullable<typeof fixture.io.context>),
        home,
        cwd,
        fs: (await import('../src/fs.js')).createReadonlyFs(),
      };
      assert.equal(await run(argv, fixture.io), 0);
      return fixture.output[0];
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

type JsonTool = { id: string; capabilities: string[]; evidence: { path: string }[]; components: { kind: string; name: string }[] };

test('default run has no LSP data, --lsp adds it without leaking values', async () =>
  lspFixture(async cli => {
    const plain = JSON.parse(await cli(['--format', 'json'])).tools as JsonTool[];
    assert.equal(
      plain.flatMap(t => t.components).some(c => c.kind === 'lsp'),
      false,
    );
    assert.equal(
      plain.flatMap(t => t.evidence).some(e => e.path.endsWith('lsp.json')),
      false,
    );
    assert.equal(
      plain.some(t => t.capabilities.includes('lsp-servers')),
      false,
    );

    const withLsp = JSON.parse(await cli(['--lsp', '--format', 'json'])).tools as JsonTool[];
    const opencode = withLsp.find(t => t.id === 'opencode');
    assert.deepEqual(
      opencode?.components.filter(c => c.kind === 'lsp').map(c => c.name),
      ['gopls'],
    );
    for (const format of ['json', 'md', 'html']) {
      const text = await cli(['--lsp', '--format', format]);
      assert.ok(text.includes('gopls'), `gopls missing from ${format}`);
      assert.ok(!text.includes('sk-secret') && !text.includes('TOKEN'), `value leaked in ${format}`);
    }
    assert.match(await cli(['--lsp']), /\nLSP servers\n(.+\n)*- OpenCode\n {2}user: gopls\n/);
  }));

test('--lsp --skills shows both sections', async () =>
  lspFixture(async cli => {
    const text = await cli(['--lsp', '--skills']);
    assert.match(text, /\nView: lsp, skills\n/);
    assert.match(text, /\nSkills\n/);
    assert.match(text, /\nLSP servers\n/);
  }));

test('-help and -H print the same usage as --help without scanning', async () => {
  const outputs: string[] = [];
  for (const flag of ['--help', '-help', '-H']) {
    const help = io();
    help.io.context = undefined;
    assert.equal(await run([flag], help.io), 0, flag);
    assert.deepEqual(help.errors, [], flag);
    outputs.push(help.output.join(''));
  }
  assert.equal(outputs[1], outputs[0]);
  assert.equal(outputs[2], outputs[0]);
});

test('--help prints the expanded help', async () => {
  const help = io();
  help.io.context = undefined;
  assert.equal(await run(['--help'], help.io), 0);
  const text = help.output.join('');
  for (const flag of focusFlags) assert.ok(text.includes(`--${flag}`), flag);
  assert.match(text, /Exit codes:/);
  assert.match(text, /Examples:/);
});

test('usage errors still print the short usage', async () => {
  const bad = io();
  assert.equal(await run(['--bogus'], bad.io), 2);
  assert.ok(bad.errors[0].startsWith('Usage: agent-rolecall [--format'));
  assert.ok(!bad.errors[0].includes('Examples:'));
  assert.ok(bad.errors[0].includes('Unknown option: --bogus'));
});

test('every focus flag is accepted', async () => {
  for (const flag of focusFlags) {
    const fixture = io();
    assert.equal(await run([`--${flag}`], fixture.io), 0, flag);
  }
});

test('--skills --format json writes a focused report to --output', async () => {
  const root = await makeTempDir('inventory-focus-cli-');
  try {
    const home = join(root, 'home'),
      cwd = join(root, 'work');
    await mkdir(join(home, '.claude', 'skills', 'review'), { recursive: true });
    await writeFile(join(home, '.claude', 'skills', 'review', 'SKILL.md'), '# review');
    await mkdir(cwd);
    await writeFile(join(cwd, '.mcp.json'), JSON.stringify({ mcpServers: { fallow: {} } }));
    const fixture = io();
    fixture.io.context = {
      ...(fixture.io.context as NonNullable<typeof fixture.io.context>),
      home,
      cwd,
      fs: (await import('../src/fs.js')).createReadonlyFs(),
    };
    assert.equal(await run(['--skills', '--skills', '--format', 'json', '--output', 'out.json'], fixture.io), 0);
    assert.equal(fixture.files[0].path, 'out.json');
    const report = JSON.parse(fixture.files[0].text);
    assert.deepEqual(report.view, ['skills']);
    const kinds = new Set(report.tools.flatMap((t: { components: { kind: string }[] }) => t.components.map(c => c.kind)));
    assert.deepEqual([...kinds], ['skill']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('no focus flag keeps JSON without view', async () => {
  const fixture = io();
  assert.equal(await run(['--format', 'json'], fixture.io), 0);
  assert.equal('view' in JSON.parse(fixture.output[0]), false);
});

test('focus never hides an incomplete scan', async () => {
  const fixture = io();
  const fail = async () => {
    throw new Error('boom');
  };
  fixture.io.context = {
    ...(fixture.io.context as NonNullable<typeof fixture.io.context>),
    fs: { stat: fail, readText: fail, list: fail, links: fail, readLink: fail, findOnPath: fail, deadLinks: fail },
    probe: { run: fail },
  };
  assert.equal(await run(['--agents', '--format', 'json'], fixture.io), 1);
  const report = JSON.parse(fixture.output[0]);
  assert.ok(report.findings.some((f: { code: string }) => f.code === 'scan-incomplete'));
});

test('a single adapter error with a focus flag still exits 0', async () => {
  const fixture = io();
  const base = fixture.io.context as NonNullable<typeof fixture.io.context>;
  // Only listing fails, so a few adapters error while the scan as a whole completes.
  fixture.io.context = {
    ...base,
    fs: {
      ...base.fs,
      async list() {
        throw new Error('boom');
      },
    },
  };
  assert.equal(await run(['--agents', '--format', 'json'], fixture.io), 0);
  const report = JSON.parse(fixture.output[0]);
  assert.ok(report.findings.some((f: { code: string }) => f.code === 'adapter-error'));
  assert.equal(
    report.findings.some((f: { code: string }) => f.code === 'scan-incomplete'),
    false,
  );
});
