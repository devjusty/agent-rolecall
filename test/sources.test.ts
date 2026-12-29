import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog, classify } from '../src/catalog.js';
import type { Adapter, ScanContext } from '../src/model.js';
import { createMetadataProbe } from '../src/probe.js';
import { scan } from '../src/scan.js';
import { dpkgAdapter as dpkg } from '../src/sources/dpkg.js';
import { homebrewAdapter as homebrew } from '../src/sources/homebrew.js';
import { npmAdapter as npm } from '../src/sources/npm.js';
import { pnpmAdapter as pnpm } from '../src/sources/pnpm.js';
import { rpmAdapter as rpm } from '../src/sources/rpm.js';

const output: Record<string, string> = {
  homebrew: JSON.stringify({
    formulae: [
      { name: 'herdr', installed: [{ version: '1.0.0' }] },
      { name: 'agent-browser', installed: [{ version: '0.2.0' }] },
      { name: 'unrelated', installed: [] },
    ],
    casks: [{ token: 'cursor', installed: '2.0' }],
  }),
  npm: JSON.stringify({
    dependencies: { 'agent-browser': { version: '0.2.0' }, '@anthropic-ai/claude-code': { version: '1.0' }, unrelated: { version: '9' } },
  }),
  pnpm: JSON.stringify([
    {
      dependencies: [
        { name: 'agent-browser', version: '0.3.0' },
        { name: 'herdr', version: '1.0' },
        { name: 'unrelated', version: '9' },
      ],
    },
  ]),
};
const context = (probeResult = output): ScanContext => ({
  home: '/home/a',
  cwd: '/work',
  platform: 'linux',
  env: {},
  fs: {
    async findOnPath() {
      return [];
    },
    async deadLinks() {
      return [];
    },
  } as unknown as ScanContext['fs'],
  probe: {
    async run(source) {
      return { stdout: probeResult[source] };
    },
  },
});

test('classifies only curated package IDs without cross-product aliasing', () => {
  assert.equal(classify('homebrew-formula', 'herdr')?.id, 'herdr');
  assert.equal(classify('npm', 'agent-browser')?.id, 'agent-browser');
  assert.equal(classify('npm', 'impeccable')?.id, 'impeccable');
  assert.equal(classify('pnpm', 'impeccable')?.id, 'impeccable');
  assert.equal(classify('npm', 'react-doctor')?.id, 'react-doctor');
  assert.equal(classify('pnpm', 'react-doctor')?.id, 'react-doctor');
  assert.equal(classify('npm', 'oxlint-plugin-react-doctor'), undefined);
  assert.equal(classify('homebrew-cask', 'cursor')?.id, 'cursor');
  assert.equal(classify('homebrew-cask', 'grok-build-app')?.id, 'cursor');
  assert.equal(classify('homebrew-cask', 'cursor-cli')?.id, 'cursor-agent');
  assert.equal(classify('homebrew-cask', 'grok-build')?.id, 'grok');
  assert.equal(classify('npm', '@xai-official/grok')?.id, 'grok');
  assert.equal(classify('pnpm', '@xai-official/grok')?.id, 'grok');
  assert.equal(classify('npm', 'unrelated'), undefined);
  assert.equal(classify('npm', 'grok'), undefined);
  assert.equal(classify('npm', 'herdr'), undefined);
});

test('fx CLI maps only fx-agent formula and excludes libfx and antonmedv/fx packages', () => {
  assert.equal(classify('homebrew-formula', 'fx-agent')?.id, 'fx');
  assert.equal(classify('homebrew-formula', 'fx'), undefined);
  assert.equal(classify('npm', 'fx'), undefined);
  assert.equal(classify('pnpm', 'fx'), undefined);
  assert.equal(classify('npm', 'libfx'), undefined);
  assert.equal(classify('pnpm', 'libfx'), undefined);
  const fx = catalog.find(entry => entry.id === 'fx');
  assert.equal(fx?.category, 'agent');
  assert.deepEqual(fx?.packages, { 'homebrew-formula': ['fx-agent'] });
  assert.deepEqual(fx?.executables, ['fx']);
});

test('Fallow package metadata maps npm and pnpm only', async () => {
  assert.equal(classify('npm', 'fallow')?.id, 'fallow');
  assert.equal(classify('pnpm', 'fallow')?.id, 'fallow');
  assert.equal(classify('homebrew-formula', 'fallow'), undefined);
  assert.equal(classify('homebrew-cask', 'fallow'), undefined);
  assert.equal(classify('npm', 'fallow-mcp'), undefined);
  const entry = catalog.find(candidate => candidate.id === 'fallow');
  assert.equal(entry?.category, 'developer-tool');
  assert.deepEqual(entry?.packages, { npm: ['fallow'], pnpm: ['fallow'] });
  assert.deepEqual(entry?.executables, ['fallow']);

  const report = await scan(
    context({
      npm: JSON.stringify({ dependencies: { fallow: { version: '1.0.0' }, 'fallow-mcp': { version: '1.0.0' } } }),
      pnpm: JSON.stringify([{ dependencies: [{ name: 'fallow', version: '1.0.0' }] }]),
    }),
    [npm, pnpm],
  );
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['fallow'],
  );
  assert.equal(report.tools[0].installed, true);
  assert.equal(report.tools[0].footprint, false);
  assert.deepEqual(report.tools[0].installSources, ['npm', 'pnpm']);
});

test('Caveman package metadata maps npm and pnpm package', async () => {
  assert.equal(classify('npm', '@caveman-ai/cli')?.id, 'caveman');
  assert.equal(classify('pnpm', '@caveman-ai/cli')?.id, 'caveman');
  assert.equal(classify('npm', 'caveman'), undefined);
  assert.equal(classify('pnpm', 'caveman'), undefined);
  const entry = catalog.find(candidate => candidate.id === 'caveman');
  assert.equal(entry?.category, 'developer-tool');
  assert.deepEqual(entry?.packages, { npm: ['@caveman-ai/cli'], pnpm: ['@caveman-ai/cli'] });
  assert.deepEqual(entry?.executables, ['caveman']);

  const report = await scan(
    context({
      npm: JSON.stringify({ dependencies: { '@caveman-ai/cli': { version: '5.1.0' } } }),
      pnpm: JSON.stringify([{ dependencies: [{ name: '@caveman-ai/cli', version: '5.1.0' }] }]),
    }),
    [npm, pnpm],
  );
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['caveman'],
  );
  assert.equal(report.tools[0].installed, true);
  assert.deepEqual(report.tools[0].installSources, ['npm', 'pnpm']);
});

test('Fabric package metadata maps only its Homebrew formula', async () => {
  assert.equal(classify('homebrew-formula', 'fabric-ai')?.id, 'fabric');
  assert.equal(classify('homebrew-formula', 'fabric'), undefined);
  assert.equal(classify('homebrew-cask', 'fabric-ai'), undefined);
  assert.equal(classify('npm', 'fabric-ai'), undefined);
  assert.equal(classify('pnpm', 'fabric-ai'), undefined);
  const entry = catalog.find(candidate => candidate.id === 'fabric');
  assert.equal(entry?.category, 'developer-tool');
  assert.deepEqual(entry?.packages, { 'homebrew-formula': ['fabric-ai'] });
  assert.deepEqual(entry?.executables, ['fabric', 'fabric-ai']);

  const report = await scan(
    context({
      homebrew: JSON.stringify({
        formulae: [{ name: 'fabric-ai', installed: [{ version: '1.0.0' }] }],
        casks: [],
      }),
    }),
    [homebrew],
  );
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['fabric'],
  );
  assert.equal(report.tools[0].installed, true);
  assert.deepEqual(report.tools[0].installSources, ['homebrew']);
});

test('Promptfoo package metadata maps Homebrew, npm and pnpm packages', async () => {
  assert.equal(classify('homebrew-formula', 'promptfoo')?.id, 'promptfoo');
  assert.equal(classify('npm', 'promptfoo')?.id, 'promptfoo');
  assert.equal(classify('pnpm', 'promptfoo')?.id, 'promptfoo');
  assert.equal(classify('homebrew-cask', 'promptfoo'), undefined);
  assert.equal(classify('npm', 'pf'), undefined);
  assert.equal(classify('pnpm', 'pf'), undefined);
  const entry = catalog.find(candidate => candidate.id === 'promptfoo');
  assert.equal(entry?.category, 'developer-tool');
  assert.deepEqual(entry?.packages, {
    'homebrew-formula': ['promptfoo'],
    npm: ['promptfoo'],
    pnpm: ['promptfoo'],
  });
  assert.deepEqual(entry?.executables, ['promptfoo']);

  const report = await scan(
    context({
      homebrew: JSON.stringify({
        formulae: [{ name: 'promptfoo', installed: [{ version: '1.0.0' }] }],
        casks: [],
      }),
      npm: JSON.stringify({ dependencies: { promptfoo: { version: '1.0.0' } } }),
      pnpm: JSON.stringify([{ dependencies: [{ name: 'promptfoo', version: '1.0.0' }] }]),
    }),
    [homebrew, npm, pnpm],
  );
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['promptfoo'],
  );
  assert.equal(report.tools[0].installed, true);
  assert.deepEqual(report.tools[0].installSources, ['homebrew', 'npm', 'pnpm']);
});

test('Crush package metadata maps only its formula and scoped npm package', async () => {
  assert.equal(classify('homebrew-formula', 'crush')?.id, 'crush');
  assert.equal(classify('npm', '@charmland/crush')?.id, 'crush');
  assert.equal(classify('pnpm', '@charmland/crush')?.id, 'crush');
  assert.equal(classify('npm', 'crush'), undefined);
  assert.equal(classify('npm', 'libfx'), undefined);
  const ctx = context({
    homebrew: JSON.stringify({ formulae: [{ name: 'crush', installed: [{ version: '1.0' }] }], casks: [] }),
    npm: JSON.stringify({ dependencies: { '@charmland/crush': { version: '1.0' } } }),
    pnpm: JSON.stringify([{ dependencies: [{ name: '@charmland/crush', version: '1.0' }] }]),
  });
  const report = await scan(ctx, [homebrew, npm, pnpm]);
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['crush'],
  );
  assert.deepEqual(report.tools[0].installSources, ['homebrew', 'npm', 'pnpm']);
});

test('Gemini CLI and Antigravity package metadata map only curated IDs', async () => {
  assert.equal(classify('homebrew-formula', 'gemini-cli')?.id, 'gemini-cli');
  assert.equal(classify('npm', '@google/gemini-cli')?.id, 'gemini-cli');
  assert.equal(classify('pnpm', '@google/gemini-cli')?.id, 'gemini-cli');
  assert.equal(classify('npm', 'gemini-cli'), undefined);
  assert.equal(classify('homebrew-cask', 'google-gemini'), undefined);
  assert.equal(classify('homebrew-cask', 'antigravity')?.id, 'antigravity');
  assert.equal(classify('homebrew-cask', 'antigravity-cli')?.id, 'antigravity-cli');
  assert.equal(classify('homebrew-cask', 'antigravity-ide')?.id, 'antigravity-ide');
  assert.equal(classify('homebrew-formula', 'antigravity'), undefined);
  assert.equal(classify('npm', 'antigravity'), undefined);
  const ctx = context({
    homebrew: JSON.stringify({
      formulae: [{ name: 'gemini-cli', installed: [{ version: '0.2.0' }] }],
      casks: [{ token: 'antigravity-cli', installed: '1.0.0' }],
    }),
    npm: JSON.stringify({ dependencies: { '@google/gemini-cli': { version: '0.2.0' } } }),
    pnpm: JSON.stringify([{ dependencies: [{ name: '@google/gemini-cli', version: '0.2.0' }] }]),
  });
  const report = await scan(ctx, [homebrew, npm, pnpm]);
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['antigravity-cli', 'gemini-cli'],
  );
  assert.deepEqual(report.tools.find(tool => tool.id === 'antigravity-cli')?.installSources, ['homebrew']);
  assert.deepEqual(report.tools.find(tool => tool.id === 'gemini-cli')?.installSources, ['homebrew', 'npm', 'pnpm']);
});

test('dpkg and rpm detect installed Linux packages, skip removed dpkg states and ignore non-Linux platforms', async () => {
  assert.equal(classify('dpkg', 'antigravity')?.id, 'antigravity');
  assert.equal(classify('rpm', 'antigravity')?.id, 'antigravity');
  assert.equal(classify('dpkg', 'cursor')?.id, 'cursor');
  assert.equal(classify('rpm', 'windsurf')?.id, 'windsurf');
  for (const source of ['dpkg', 'rpm'] as const) assert.equal(classify(source, 'devin-desktop')?.id, 'windsurf');
  assert.equal(classify('dpkg', 'unrelated'), undefined);
  const ctx = context({
    dpkg: ['antigravity\t1.2.3-1\tii ', 'cursor\t0.9.0\trc ', 'g++\t4:13.2.0-7ubuntu1\tii ', 'unrelated\t2.0.0\tii '].join('\n'),
    rpm: ['antigravity\t1.2.3-1', 'windsurf\t1.5.0-1', 'gpg-pubkey\tdeadbeef-1'].join('\n'),
  });
  const report = await scan(ctx, [dpkg, rpm]);
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['antigravity', 'windsurf'],
  );
  assert.deepEqual(report.tools.find(tool => tool.id === 'antigravity')?.installSources, ['dpkg', 'rpm']);
  assert.equal(report.tools.find(tool => tool.id === 'antigravity')?.version, '1.2.3-1');
  assert.equal(
    report.findings.some(finding => finding.code === 'malformed-package-metadata'),
    false,
  );
  const mac = await scan({ ...ctx, platform: 'darwin' }, [dpkg, rpm]);
  assert.deepEqual(mac.tools, []);
  assert.deepEqual(mac.findings, []);
});

test('dpkg and rpm report malformed output without crashing', async () => {
  const ctx = context({ dpkg: 'not-tsv', rpm: 'too\tmany\tfields' });
  const report = await scan(ctx, [dpkg, rpm]);
  assert.deepEqual(report.tools, []);
  assert.equal(report.findings.filter(finding => finding.code === 'malformed-package-metadata').length, 2);
});

test('merges package sources, versions disagreement and agent config evidence', async () => {
  const config: Adapter = {
    id: 'config',
    async scan() {
      return {
        tools: [
          {
            id: 'claude-code',
            name: 'Claude Code',
            category: 'agent',
            installed: false,
            footprint: true,
            evidence: [],
            components: [],
            capabilities: ['skills'],
            installSources: [],
          },
        ],
        findings: [],
      };
    },
  };
  const report = await scan(context(), [config, homebrew, npm, pnpm]);
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['agent-browser', 'claude-code', 'cursor', 'herdr'],
  );
  assert.deepEqual(report.tools.find(tool => tool.id === 'agent-browser')?.installSources, ['homebrew', 'npm', 'pnpm']);
  assert.equal(report.tools.find(tool => tool.id === 'agent-browser')?.version, undefined);
  assert.equal(report.tools.find(tool => tool.id === 'claude-code')?.installed, true);
  assert.deepEqual(report.tools.find(tool => tool.id === 'claude-code')?.capabilities, ['skills']);
});

test('malformed or missing package source preserves other adapters', async () => {
  const ctx = context({ ...output, homebrew: '{not-json' });
  ctx.probe.run = async source =>
    source === 'pnpm' ? { stdout: '', error: 'unavailable' } : { stdout: source === 'homebrew' ? '{bad' : output.npm };
  const report = await scan(ctx, [homebrew, npm, pnpm]);
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['agent-browser', 'claude-code'],
  );
  assert.ok(report.findings.some(finding => finding.code === 'malformed-package-metadata'));
  assert.ok(report.findings.some(finding => finding.code === 'package-source-unavailable'));
});

test('probe uses only fixed read-only argv and no shell', async () => {
  const calls: string[] = [];
  const limits: string[] = [];
  const probe = createMetadataProbe(
    {},
    async (file, args, options) => {
      calls.push(`${file} ${args.join(' ')}`);
      assert.equal(options.shell, false);
      limits.push(`${file.split('/').pop()} ${options.timeout} ${options.maxBuffer}`);
      assert.equal(options.cwd, '/');
      assert.equal(options.env.COREPACK_ENABLE_NETWORK, '0');
      assert.equal(options.env.pnpm_config_offline, 'true');
      assert.equal(options.env.npm_config_offline, 'true');
      assert.notEqual(options.env.npm_config_userconfig, options.env.npm_config_globalconfig);
      assert.notEqual(options.env.pnpm_config_userconfig, options.env.pnpm_config_globalconfig);
      assert.equal(options.env.PATH?.includes('/work'), false);
      return { stdout: '{}' };
    },
    async source => `/usr/bin/${source === 'homebrew' ? 'brew' : source === 'dpkg' ? 'dpkg-query' : source}`,
  );
  for (const source of ['homebrew', 'npm', 'pnpm', 'dpkg', 'rpm'] as const) await probe.run(source);
  assert.deepEqual(calls, [
    '/usr/bin/brew info --json=v2 --installed',
    '/usr/bin/npm ls --global --depth=0 --json',
    '/usr/bin/pnpm list --global --depth=0 --json',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: dpkg-query format, not a JS template
    '/usr/bin/dpkg-query -W -f=${Package}\\t${Version}\\t${db:Status-Abbrev}\\n',
    '/usr/bin/rpm -qa --qf %{NAME}\\t%{VERSION}-%{RELEASE}\\n',
  ]);
  // Asserted here, not in the runner: the probe turns a runner throw into an 'unavailable' result.
  // Homebrew's JSON is large and slow to build; every other manager keeps the tighter limits.
  const mib = 1024 * 1024;
  assert.deepEqual(limits, [
    `brew 15000 ${8 * mib}`,
    `npm 5000 ${2 * mib}`,
    `pnpm 5000 ${2 * mib}`,
    `dpkg-query 5000 ${2 * mib}`,
    `rpm 5000 ${2 * mib}`,
  ]);
});

test('probe reports a timeout or oversized output distinctly from other failures', async () => {
  const failing = (error: Error & { killed?: boolean; signal?: string; code?: string }) =>
    createMetadataProbe(
      {},
      async () => {
        throw error;
      },
      async () => '/usr/bin/brew',
    );
  const timedOut = Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM' });
  const tooLarge = Object.assign(new Error('stdout maxBuffer length exceeded'), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' });
  assert.equal((await failing(timedOut).run('homebrew')).error, 'timeout');
  assert.equal((await failing(tooLarge).run('homebrew')).error, 'too-large');
  assert.equal((await failing(new Error('exit 1')).run('homebrew')).error, 'unavailable');

  const messages = async (error: string) =>
    (await scan({ ...context(), probe: { run: async () => ({ stdout: '', error }) } }, [homebrew])).findings.map(f => f.message);
  assert.deepEqual(await messages('timeout'), ['homebrew inventory unavailable (timed out)']);
  assert.deepEqual(await messages('too-large'), ['homebrew inventory unavailable (output too large)']);
  assert.deepEqual(await messages('unavailable'), ['homebrew inventory unavailable']);
});

test('probe puts the resolved manager directory first in PATH while keeping only trusted dirs', async () => {
  let probePath = '';
  const probe = createMetadataProbe(
    { PATH: '/work/bin:/home/a/.local/bin' },
    async (_file, _args, options) => {
      probePath = options.env.PATH || '';
      return { stdout: '{}' };
    },
    async () => '/home/linuxbrew/.linuxbrew/bin/npm',
  );
  await probe.run('npm');
  const entries = probePath.split(':');
  assert.equal(entries[0], '/home/linuxbrew/.linuxbrew/bin');
  assert.equal(new Set(entries).size, entries.length);
  assert.equal(entries.includes('/work/bin'), false);
  assert.equal(entries.includes('/home/a/.local/bin'), false);
});

test('probe does not execute a project-local manager from PATH', async () => {
  const calls: string[] = [];
  const probe = createMetadataProbe({ PATH: '/work/node_modules/.bin:/work' }, async file => {
    calls.push(file);
    return { stdout: '{}' };
  });
  for (const source of ['homebrew', 'npm', 'pnpm'] as const) await probe.run(source);
  assert.ok(calls.every(file => !file.startsWith('/work/')));
});

test('not-found package probes report not probed and suppress npm/pnpm when managed covers them', async () => {
  const probe = createMetadataProbe(
    {},
    async () => ({ stdout: '{}' }),
    async () => undefined,
  );
  assert.equal((await probe.run('npm')).error, 'not-found');
  assert.equal((await probe.run('rpm')).error, 'not-found');

  // Managers exist on PATH but outside the trusted dirs.
  const notFoundCtx: ScanContext = {
    ...context(),
    fs: {
      async findOnPath(name: string) {
        return [`/opt/untrusted/bin/${name}`];
      },
      async deadLinks() {
        return [];
      },
    } as unknown as ScanContext['fs'],
    probe: {
      async run() {
        return { stdout: '', error: 'not-found' };
      },
    },
  };
  const absentCtx: ScanContext = {
    ...notFoundCtx,
    fs: {
      async findOnPath() {
        return [];
      },
      async deadLinks() {
        return [];
      },
    } as unknown as ScanContext['fs'],
  };
  assert.deepEqual((await scan(absentCtx, [npm, pnpm, rpm])).findings, []);
  const bare = await scan(notFoundCtx, [npm, pnpm, rpm]);
  assert.deepEqual(
    bare.findings.map(finding => finding.message),
    [
      'npm not probed (not in trusted dirs; nvm/fnm/pnpm roots are scanned from disk)',
      'pnpm not probed (not in trusted dirs; its global packages could not be read from disk)',
      'rpm not probed (not in trusted dirs)',
    ],
  );

  const managedAdapter: Adapter = {
    id: 'managed',
    async scan() {
      return {
        tools: [
          {
            id: 'codex',
            name: 'Codex',
            category: 'agent',
            installed: true,
            footprint: false,
            evidence: [
              {
                path: '/home/a/.nvm/versions/node/v22/lib/node_modules/@openai/codex/package.json',
                detector: 'managed',
                confidence: 'confirmed',
                scope: 'user',
                kind: 'package',
              },
            ],
            components: [],
            capabilities: [],
            installSources: ['npm'],
          },
          {
            id: 'agent-browser',
            name: 'Agent Browser',
            category: 'developer-tool',
            installed: true,
            footprint: false,
            evidence: [
              {
                path: '/home/a/.local/share/pnpm/global/5/package.json',
                detector: 'managed',
                confidence: 'confirmed',
                scope: 'user',
                kind: 'package',
              },
            ],
            components: [],
            capabilities: [],
            installSources: ['pnpm'],
          },
        ],
        findings: [],
      };
    },
  };
  const covered = await scan(notFoundCtx, [managedAdapter, npm, pnpm, rpm]);
  assert.deepEqual(
    covered.findings.map(finding => finding.message),
    ['rpm not probed (not in trusted dirs)'],
  );

  const failedCtx: ScanContext = {
    ...context(),
    probe: {
      async run() {
        return { stdout: '', error: 'unavailable' };
      },
    },
  };
  const failed = await scan(failedCtx, [managedAdapter, npm, pnpm]);
  assert.deepEqual(
    failed.findings.map(finding => finding.message),
    ['npm inventory unavailable', 'pnpm inventory unavailable'],
  );
});

test('package entries are validated at the name and version length limits', async () => {
  const npmOutput = JSON.stringify({
    dependencies: {
      'agent-browser': { version: '1'.repeat(128) },
      'oh-my-openagent': {},
      '@anthropic-ai/claude-code': { version: '1'.repeat(129) },
      fallow: { version: 3 },
      'bad name': { version: '1' },
      ['a'.repeat(257)]: { version: '1' },
    },
  });
  const report = await scan(context({ ...output, npm: npmOutput }), [npm]);
  assert.deepEqual(report.tools.map(tool => tool.id).sort(), ['agent-browser', 'oh-my-openagent']);
  assert.equal(report.findings.filter(finding => finding.message === 'npm returned an invalid package entry').length, 4);
});

test('pnpm dependency maps are recognized and malformed package versions remain local warnings', async () => {
  const ctx = context({
    ...output,
    pnpm: JSON.stringify([{ dependencies: { 'agent-browser': { version: '3' } } }]),
    npm: JSON.stringify({ dependencies: { 'agent-browser': { version: [[1]] }, '@anthropic-ai/claude-code': { version: '2' } } }),
  });
  const report = await scan(ctx, [npm, pnpm, homebrew]);
  assert.ok(report.tools.some(tool => tool.id === 'herdr'));
  assert.ok(report.tools.find(tool => tool.id === 'agent-browser')?.installSources.includes('pnpm'));
  assert.ok(report.findings.some(finding => finding.code === 'malformed-package-metadata'));
});

test('a third conflicting version cannot restore a definitive version', async () => {
  const ctx = context({
    homebrew: JSON.stringify({ formulae: [{ name: 'agent-browser', installed: [{ version: '1' }] }], casks: [] }),
    npm: JSON.stringify({ dependencies: { 'agent-browser': { version: '2' } } }),
    pnpm: JSON.stringify([{ dependencies: { 'agent-browser': { version: '3' } } }]),
  });
  const report = await scan(ctx, [homebrew, npm, pnpm]);
  assert.equal(report.tools.find(tool => tool.id === 'agent-browser')?.version, undefined);
});

test('probed npm packages name the system Node.js install', async () => {
  const result = await npm.scan(context());
  assert.ok(result.tools.length);
  for (const tool of result.tools) assert.deepEqual(tool.evidence[0].node, { manager: 'system' });
});

test('Warp packages map to one agent that is also a developer tool', async () => {
  for (const cask of ['warp', 'warp@preview', 'warp-agent-cli', 'oz', 'oz@preview']) {
    assert.equal(classify('homebrew-cask', cask)?.id, 'warp');
  }
  for (const name of ['warp-terminal', 'oz-stable', 'oz-preview']) {
    assert.equal(classify('dpkg', name)?.id, 'warp');
    assert.equal(classify('rpm', name)?.id, 'warp');
  }
  assert.equal(classify('npm', 'warp'), undefined);
  assert.equal(classify('homebrew-cask', 'cloudflare-warp'), undefined);
  const ctx = context({
    homebrew: JSON.stringify({
      formulae: [{ name: 'crush', installed: [{ version: '1.0' }] }],
      casks: [{ token: 'warp', installed: '0.2026.12.16' }],
    }),
  });
  const { tools } = await scan(ctx, [homebrew]);
  const [crush, warp] = tools;
  assert.deepEqual([warp.id, warp.category, warp.alsoCategory, warp.installed], ['warp', 'agent', 'developer-tool', true]);
  assert.equal(crush.id, 'crush');
  assert.equal('alsoCategory' in crush, false);
});

test('editors with a built-in agent are also developer tools; their command-line agents are not', async () => {
  const ctx = context({
    homebrew: JSON.stringify({
      formulae: [],
      casks: ['cursor', 'devin-desktop', 'devin-cli'].map(token => ({ token, installed: '1.0' })),
    }),
  });
  const { tools } = await scan(ctx, [homebrew]);
  assert.deepEqual(
    tools.map(tool => [tool.id, tool.category, tool.alsoCategory]),
    [
      ['cursor', 'agent', 'developer-tool'],
      ['devin', 'agent', undefined],
      ['windsurf', 'agent', 'developer-tool'],
    ],
  );
  assert.equal(catalog.find(entry => entry.id === 'cursor-agent')?.alsoCategory, undefined);
});
