import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Basis, Report, Tool } from '../src/model.js';
import { renderHtml } from '../src/render/html.js';
import { renderJson } from '../src/render/json.js';
import { renderMarkdown } from '../src/render/markdown.js';
import { visibleSections } from '../src/render/shared.js';
import { renderTerminal } from '../src/render/terminal.js';

const path = '/tmp/a|`<>&"\'';
const source = { path, detector: 'fixture', confidence: 'confirmed' as const, scope: 'project' as const, kind: 'config' as const };
const report: Report = {
  schemaVersion: 1,
  generatedAt: '2026-12-18T00:00:00Z',
  scope: { home: '/home/a', cwd: '/work', platform: 'linux' },
  tools: [
    {
      id: 'agent',
      name: 'Agent|`<>&"\'\nBreak',
      category: 'agent',
      installed: false,
      footprint: true,
      evidence: [source],
      components: [{ kind: 'skill', name: 'Review|`<>&"\'', source, status: 'present' }],
      capabilities: ['skills'],
      installSources: [],
    },
    {
      id: 'herdr',
      name: 'Herdr',
      category: 'developer-tool',
      installed: true,
      footprint: false,
      evidence: [source],
      components: [],
      capabilities: [],
      installSources: ['homebrew'],
    },
  ],
  findings: [{ code: 'malformed-config', severity: 'warning', message: 'Invalid <config>', toolIds: ['agent'], path }],
  comparison: {
    tools: [
      { id: 'agent', installed: false, footprint: true, capabilities: ['skills'], findings: { info: 0, warning: 1, error: 0 } },
      { id: 'herdr', installed: true, footprint: false, capabilities: [], findings: { info: 0, warning: 0, error: 0 } },
    ],
  },
};

test('terminal separates agents and developer tools; JSON exposes normalized schema', () => {
  assert.match(renderTerminal(report), /Agents/);
  assert.match(renderTerminal(report), /Developer tools/);
  const json = JSON.parse(renderJson(report));
  assert.equal(json.schemaVersion, 1);
  assert.deepEqual(json.tools[0].installed, false);
  assert.deepEqual(json.tools[0].footprint, true);
  assert.deepEqual(json.tools[1].installed, true);
  assert.deepEqual(json.tools[1].footprint, false);
  assert.deepEqual(json.tools[1].installSources, ['homebrew']);
  assert.match(renderTerminal(report), /config only$/m);
});

test('terminal falls back to executable path when no package source is known', () => {
  const execEvidence = { ...source, kind: 'executable' as const, path: '/home/a/.local/bin/agy' };
  const sample: Report = {
    ...report,
    tools: [
      {
        id: 'antigravity',
        name: 'Antigravity',
        category: 'agent',
        installed: true,
        footprint: false,
        evidence: [execEvidence, execEvidence],
        components: [],
        capabilities: [],
        installSources: [],
      },
      {
        id: 'codex',
        name: 'Codex',
        category: 'agent',
        installed: true,
        footprint: false,
        evidence: [{ ...execEvidence, path: '/usr/local/bin/codex' }],
        components: [],
        capabilities: [],
        installSources: ['npm'],
      },
      {
        id: 'fx',
        name: 'fx',
        category: 'agent',
        installed: false,
        footprint: true,
        evidence: [source],
        components: [],
        capabilities: [],
        installSources: [],
      },
    ],
  };
  const rendered = renderTerminal(sample);
  assert.match(rendered, /^ {2}- Antigravity {2}~\/\.local\/bin\/agy$/m);
  assert.match(rendered, /^ {2}- Codex {8}npm$/m);
  assert.match(rendered, /^ {2}- fx {11}config only$/m);
});

test('Markdown escapes untrusted cells and keeps detail sections readable', () => {
  const md = renderMarkdown(report);
  for (const section of ['Agents', 'Developer tools', 'Components', 'Comparison', 'Findings']) assert.ok(md.includes(section));
  assert.ok(md.includes('Agent\\|\\`'));
  assert.ok(md.includes('Review\\|\\`'));
  assert.equal(md.includes('Agent|`'), false);
  assert.equal(md.includes('\nBreak |'), false);
});

test('Markdown treats discovered images and links as inert text', () => {
  const unsafe: Report = { ...report, tools: [{ ...report.tools[0], name: '![pixel](https://example.invalid/pixel)' }] };
  const md = renderMarkdown(unsafe);
  assert.equal(md.includes('![pixel]('), false);
  assert.ok(md.includes('\\!\\[pixel\\]\\('));
  assert.ok(md.includes('&lt;&gt;&amp;'));
  assert.equal(md.includes('&amp;lt;'), false);
});

test('HTML is offline and escapes all special characters in content and attributes', () => {
  const html = renderHtml(report);
  for (const section of ['Agents', 'Developer tools', 'Components', 'Comparison', 'Findings']) assert.ok(html.includes(section));
  assert.ok(html.includes('&lt;&gt;&amp;&quot;&#39;'));
  assert.equal(html.includes(path), false);
  assert.equal(html.includes('<script src='), false);
  assert.equal(html.includes('http://'), false);
});

test('--audit terminal output shows skill and hook counts; default does not', () => {
  const source = { path: '/s', detector: 'x', confidence: 'confirmed' as const, scope: 'user' as const, kind: 'directory' as const };
  const tool = {
    id: 'claude-code',
    name: 'Claude Code',
    category: 'agent' as const,
    installed: true,
    footprint: false,
    evidence: [source],
    components: [
      { kind: 'skill' as const, name: 'a', source },
      { kind: 'skill' as const, name: 'b', source },
      { kind: 'hook' as const, name: 'PreToolUse', source },
    ],
    capabilities: [],
    installSources: [],
  };
  const report: Report = {
    schemaVersion: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    scope: { home: '/h', cwd: '/w', platform: 'linux' },
    tools: [tool],
    findings: [],
    comparison: { tools: [] },
  };
  assert.match(renderTerminal(report, true), /- Claude Code {2}installed\n {6}Counts {4}2 skills, 1 hook\n/);
  assert.doesNotMatch(renderTerminal(report), /Counts/);
});

test('--skills terminal section groups skill names by scope and flags missing manifests', () => {
  const at = (scope: 'user' | 'project') => ({
    path: `/${scope}`,
    detector: 'x',
    confidence: 'confirmed' as const,
    scope,
    kind: 'directory' as const,
  });
  const tool = {
    id: 'claude-code',
    name: 'Claude Code',
    category: 'agent' as const,
    installed: true,
    footprint: false,
    evidence: [at('user')],
    components: [
      { kind: 'skill' as const, name: 'b', source: at('user') },
      { kind: 'skill' as const, name: 'a', source: at('user') },
      { kind: 'skill' as const, name: 'p', source: at('project') },
      { kind: 'skill' as const, name: 'bad', source: at('project'), status: 'missing' as const },
      { kind: 'hook' as const, name: 'PreToolUse', source: at('user') },
    ],
    capabilities: [],
    installSources: [],
  };
  const report: Report = {
    schemaVersion: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    scope: { home: '/h', cwd: '/w', platform: 'linux' },
    tools: [tool],
    findings: [],
    comparison: { tools: [] },
  };
  const out = renderTerminal({ ...report, view: ['skills'] });
  assert.match(
    out,
    /\nSkills\n- Claude Code \(4\)\n {2}user \(2\): a, b\n {2}project \(2\): bad \(missing SKILL\.md\), p\nTotal: 4 skill entries, 4 unique\n\nSummary: /,
  );
  assert.doesNotMatch(renderTerminal(report), /\nSkills\n/);
  assert.doesNotMatch(out, /Agents|Developer tools/);
  assert.match(out, /\nSummary: /);
});

test('terminal shortens home paths, collapses extra executables, counts sections and wraps long lists', () => {
  const at = (path: string) => ({ ...source, kind: 'executable' as const, path });
  const plugins = ['alpha-plugin', 'beta-plugin', 'gamma-plugin', 'delta-plugin'].map(name => ({ kind: 'plugin' as const, name, source }));
  const sample: Report = {
    ...report,
    findings: [
      { code: 'x', severity: 'warning', message: 'w', toolIds: ['cursor'], path: '/home/a/.cursor/x' },
      { code: 'y', severity: 'info', message: 'i' },
    ],
    tools: [
      {
        id: 'cursor',
        name: 'Cursor',
        category: 'agent',
        installed: true,
        footprint: false,
        evidence: [at('/home/a/.local/bin/cursor'), at('/mnt/c/cursor')],
        components: plugins,
        capabilities: [],
        installSources: [],
      },
    ],
  };
  const plain = renderTerminal(sample, true);
  assert.match(
    plain,
    /Agents: 1 installed\n {2}- Cursor {2}~\/\.local\/bin\/cursor \(\+1 more\)\n {6}Plugins {3}alpha-plugin, beta-plugin, delta-plugin, gamma-plugin\n/,
  );
  assert.match(plain, /Developer tools: none detected/);
  assert.match(plain, /^ {2}warning {2}Cursor: w \(~\/\.cursor\/x\)$/m);
  assert.match(plain, /^ {2}info {5}scan: i$/m);
  assert.match(plain, /Summary: 1 agent, 0 developer tools, 2 findings \(1 warning\)\.\n$/);
  assert.match(renderTerminal(sample), /2 findings \(1 warning\)\. Run with --audit to see the findings\.\n$/);
  const wrapped = renderTerminal(sample, false, 45);
  assert.match(wrapped, / {6}Plugins {3}alpha-plugin, beta-plugin,\n {16}delta-plugin, gamma-plugin\n/);
  assert.ok(wrapped.split('\n').every(l => l.length <= 45 || !l.includes('plugin')));
});

test('Markdown and HTML show footprint basis, component scope and tool names', () => {
  const tool = (id: string, name: string, installed: boolean, footprint: boolean, basis: Basis[]): Tool => ({
    id,
    name,
    category: 'agent',
    installed,
    footprint,
    evidence: [],
    components: [
      { kind: 'skill', name: 'review', source: { path: '/p', detector: id, confidence: 'confirmed', scope: 'project', kind: 'directory' } },
    ],
    capabilities: [],
    installSources: [],
    basis,
  });
  const base = report;
  const withTools: Report = {
    ...base,
    tools: [tool('devin', 'Devin', false, true, ['config']), tool('x', 'X', true, false, ['executable'])],
    comparison: {
      tools: [{ id: 'devin', installed: false, footprint: true, capabilities: [], findings: { info: 0, warning: 0, error: 0 } }],
    },
    findings: [{ code: 'c', severity: 'info', message: 'm', toolIds: ['devin'] }],
  };
  const md = renderMarkdown(withTools);
  assert.ok(md.includes('| Devin | not installed; footprint: config only |'));
  assert.ok(md.includes('| X | installed; no footprint |'));
  assert.ok(md.includes('| Devin | project | skill | review |'));
  assert.ok(md.includes('| info | Devin | m |'));
  const html = renderHtml(withTools);
  assert.ok(html.includes('not installed; footprint: config only'));
  assert.ok(html.includes('<summary>Devin (1)</summary>'));
  assert.ok(html.includes('<td>project</td><td>skill</td>'));
});

test('Markdown and HTML add counts, a summary, short home paths and a readable time', () => {
  const home = '/home/u';
  const tool: Tool = {
    id: 'a',
    name: 'A',
    category: 'agent',
    installed: true,
    footprint: false,
    evidence: [],
    components: [
      {
        kind: 'skill',
        name: 's',
        source: { path: `${home}/.a/skills/s`, detector: 'a', confidence: 'confirmed', scope: 'user', kind: 'directory' },
      },
    ],
    capabilities: [],
    installSources: [],
  };
  const r: Report = {
    ...report,
    generatedAt: '2026-12-18T21:28:45.949Z',
    scope: { ...report.scope, home },
    tools: [tool],
    findings: [{ code: 'c', severity: 'warning', message: 'm', toolIds: ['a'], path: `${home}/.a/x` }],
  };
  const md = renderMarkdown(r);
  for (const text of [
    '## Agents (1)',
    '## Components (1)',
    '## Findings (1)',
    'Summary: 1 agent, 0 developer tools, 1 finding (1 warning)',
    'Generated: 2026-12-18 21:28 UTC',
    '| ~/.a/skills/s |',
    '| ~/.a/x |',
  ])
    assert.ok(md.includes(text), text);
  const html = renderHtml(r);
  for (const text of ['Agents (1)', 'class="s-installed"', 'class="v-warning"', '~/.a/skills/s', '2026-12-18 21:28 UTC'])
    assert.ok(html.includes(text), text);
  assert.equal(html.includes(`${home}/.a`), false);
});

test('terminal shows LSP lines per scope', () => {
  const at = (scope: 'user' | 'project', path: string) => ({ ...source, scope, path });
  const tool: Tool = {
    ...report.tools[0],
    name: 'Agent',
    components: [
      { kind: 'lsp', name: 'gopls', source: at('user', '/a') },
      { kind: 'lsp', name: 'pyright', source: at('project', '/b') },
      { kind: 'lsp', name: 'gopls', source: at('user', '/c') },
    ],
  };
  const text = renderTerminal({ ...report, tools: [tool] });
  assert.match(text, /\n {6}LSP {7}user: gopls\n {16}project: pyright\n/);
});

test('visibleSections follows the view', () => {
  const at = (view?: string[]) => visibleSections({ ...report, view });
  assert.deepEqual(at(), { agents: true, developerTools: true, components: [] });
  assert.deepEqual(at(['agents']), { agents: true, developerTools: false, components: [] });
  assert.deepEqual(at(['agents', 'mcp']), { agents: false, developerTools: false, components: ['mcp'] });
  assert.deepEqual(at(['mcp', 'skills']), { agents: false, developerTools: false, components: ['skill', 'mcp'] });
});

test('terminal component views list each kind by tool and scope', () => {
  const at = (scope: 'user' | 'project') => ({ ...source, scope });
  const tool: Tool = {
    ...report.tools[0],
    name: 'Agent',
    components: [
      { kind: 'hook', name: 'PreToolUse', source: at('user') },
      { kind: 'mcp', name: 'fallow', source: at('project') },
    ],
  };
  const text = renderTerminal({ ...report, tools: [tool], view: ['hooks', 'mcp'] });
  assert.match(text, /\nView: hooks, mcp\n/);
  assert.match(text, /\nHooks\n- Agent\n {2}user: PreToolUse\n\nMCP servers\n- Agent\n {2}project: fallow\n\nSummary: /);
  assert.doesNotMatch(text, /Agents:|Developer tools:/);
  assert.match(text, /\nSummary: /);
  assert.match(renderTerminal({ ...report, tools: [], view: ['plugins'] }), /\nPlugins\n- None detected\n/);
});

test('terminal tool views omit the other category', () => {
  const text = renderTerminal({ ...report, view: ['agents'] });
  assert.match(text, /\nAgents: 1 config only\n/);
  assert.doesNotMatch(text, /Developer tools/);
});

test('Markdown and HTML omit sections outside the view', () => {
  for (const render of [renderMarkdown, renderHtml]) {
    const full = render(report);
    for (const header of ['Agents (', 'Developer tools (', 'Components (', 'Comparison (', 'Findings ('])
      assert.ok(full.includes(header), header);
    assert.ok(!full.includes('View:'));
    const agents = render({ ...report, view: ['agents'] });
    assert.ok(agents.includes('View: agents'));
    assert.ok(agents.includes('Agents (') && !agents.includes('Developer tools'));
    const mcp = render({ ...report, view: ['mcp'] });
    assert.ok(mcp.includes('View: mcp'));
    assert.ok(mcp.includes('Components (') && mcp.includes('Findings ('));
    assert.ok(!mcp.includes('Agents (') && !mcp.includes('Developer tools') && !mcp.includes('Comparison ('));
  }
});

test('component sections name tools known only through findings', () => {
  const text = renderTerminal({
    ...report,
    tools: [],
    findings: [{ code: 'unreadable-config', severity: 'warning', message: 'x', toolIds: ['cursor'], kinds: ['mcp'] }],
    view: ['mcp'],
  });
  assert.match(text, /\nMCP servers\n- cursor: none listed; see findings \(1\)\n/);
});

test('terminal --audit names the Node.js installs behind npm; the default line does not', () => {
  const pkg = (path: string, node: NonNullable<Report['tools'][number]['evidence'][number]['node']>) => ({
    ...source,
    kind: 'package' as const,
    path,
    node,
  });
  const sample: Report = {
    ...report,
    tools: [
      {
        id: 'codex',
        name: 'Codex',
        category: 'agent',
        installed: true,
        footprint: false,
        evidence: [
          pkg('/f/v20', { manager: 'fnm', version: 'v20.11.0', active: false }),
          pkg('/n/v9', { manager: 'nvm', version: 'v9.0.0', active: false }),
          pkg('/n/v24', { manager: 'nvm', version: 'v24.18.0', active: true }),
          pkg('npm:@openai/codex', { manager: 'system' }),
        ],
        components: [],
        capabilities: [],
        installSources: ['homebrew', 'npm'],
      },
    ],
  };
  assert.match(renderTerminal(sample), /- Codex {2}homebrew, npm$/m);
  assert.match(renderTerminal(sample, true), /- Codex {2}homebrew, npm \(system, nvm v9\.0\.0, nvm v24\.18\.0 on PATH, fnm v20\.11\.0\)$/m);
});

test('terminal lists installed tools first by name, moves unattributed resources out, and drops plugin suffixes', () => {
  const tool = (id: string, name: string, installed: boolean, components: Tool['components'] = []): Tool => ({
    id,
    name,
    category: 'agent',
    installed,
    footprint: !installed,
    evidence: [source],
    components,
    capabilities: [],
    installSources: installed ? ['homebrew'] : [],
  });
  const plugin = (name: string) => ({ kind: 'plugin' as const, name, source });
  const sample: Report = {
    ...report,
    tools: [
      tool('b', 'beta', false),
      tool('generic', 'Unattributed agent resources', false),
      tool('z', 'Zed', true),
      tool('a', 'Alpha', true, [plugin('fallow@fallow-skills'), plugin('@scope/pkg'), plugin('caveman@caveman')]),
    ],
  };
  const text = renderTerminal(sample);
  assert.match(
    text,
    /Agents: 2 installed, 1 config only\n {2}- Alpha {2}homebrew\n.*\n {2}- Zed {4}homebrew\n {2}- beta {3}config only\n\n/,
  );
  assert.match(text, /\nUnattributed\n {2}- Unattributed agent resources {2}config only\n/);
  assert.match(text, /Plugins {3}@scope\/pkg, caveman, fallow\n/);
  assert.match(renderTerminal(sample, true), /Plugins {3}@scope\/pkg, caveman@caveman, fallow@fallow-skills\n/);
});

test('terminal colour and status marks appear only when asked for', () => {
  const plain = renderTerminal(report);
  assert.equal(plain.includes('\x1b['), false);
  assert.equal(/[✓○]/.test(plain), false);
  const coloured = renderTerminal(report, false, undefined, true);
  assert.ok(coloured.includes('\x1b['));
  assert.match(coloured, /✓/);
  assert.match(coloured, /○/);
});

test('a name longer than the name column puts its source on the next line, in the column', () => {
  const long = 'A very long agent name that exceeds the column';
  const tool = (id: string, name: string): Tool => ({
    id,
    name,
    category: 'agent',
    installed: true,
    footprint: false,
    evidence: [source],
    components: [],
    capabilities: [],
    installSources: ['homebrew'],
  });
  const text = renderTerminal({ ...report, tools: [tool('a', 'Short'), tool('b', long)] });
  assert.match(text, /\n {2}- A very long agent name that exceeds the column\n {34}homebrew\n/);
  assert.match(text, /\n {2}- Short {25}homebrew\n/);
});

test('the summary does not count unattributed shared resources as an agent', () => {
  const generic: Tool = { ...report.tools[0], id: 'generic', name: 'Unattributed agent resources' };
  const withShared: Report = { ...report, tools: [...report.tools, generic] };
  for (const render of [renderTerminal, renderMarkdown, renderHtml]) {
    assert.match(render(withShared), /1 agent, 1 developer tool, 1 finding/);
  }
});

test('a tool with a second category is listed and counted once', () => {
  const warp: Tool = {
    id: 'warp',
    name: 'Warp',
    category: 'agent',
    alsoCategory: 'developer-tool',
    installed: false,
    footprint: true,
    evidence: [source],
    components: [],
    capabilities: [],
    installSources: [],
  };
  const only = (view?: string[]): Report => ({ ...report, tools: [warp], findings: [], comparison: { tools: [] }, ...(view && { view }) });
  for (const view of [undefined, ['agents', 'developer-tools']]) {
    const text = renderTerminal(only(view));
    assert.match(text, /Warp\s+config only \(also a developer tool\)/);
    assert.match(text, /Developer tools: none detected/);
    assert.match(text, /Summary: 1 agent, 0 developer tools/);
  }
  const developer = renderTerminal(only(['developer-tools']));
  assert.match(developer, /Developer tools: 1 config only/);
  assert.match(developer, /Warp\s+config only \(also an agent\)/);
  assert.match(developer, /Summary: 0 agents, 1 developer tool,/);
  assert.match(renderTerminal(only(['developer-tools', 'mcp'])), /Summary: 0 agents, 1 developer tool,/);
  const markdown = renderMarkdown(only());
  assert.match(markdown, /## Agents \(1\)/);
  assert.match(markdown, /## Developer tools \(0\)/);
  assert.match(markdown, /also a developer tool/);
  assert.match(renderMarkdown(only(['developer-tools'])), /## Developer tools \(1\)[\s\S]*also an agent/);
  const html = renderHtml(only());
  assert.match(html, /Agents \(1\)/);
  assert.match(html, /Developer tools \(0\)/);
  assert.match(html, /also a developer tool/);
  assert.match(renderHtml(only(['developer-tools'])), /Developer tools \(1\)[\s\S]*also an agent/);
  assert.equal(JSON.parse(renderJson(only())).tools[0].alsoCategory, 'developer-tool');
});

test('every format marks a component that is turned off', () => {
  const component = (kind: 'plugin' | 'mcp' | 'skill', name: string, extra = {}) => ({ kind, name, source, ...extra });
  const tool: Tool = {
    ...report.tools[0],
    components: [
      component('plugin', 'plug-off@mk', { disabled: true }),
      component('plugin', 'plug-on@mk'),
      component('mcp', 'server-off', { disabled: true }),
      component('skill', 'skill-off', { disabled: true, status: 'present', linkTarget: '/x' }),
    ],
  };
  const full = { ...report, tools: [tool] };
  const terminal = renderTerminal(full);
  assert.match(terminal, /plug-off \(off\), plug-on\n/);
  assert.match(terminal, /server-off \(off\)/);
  assert.match(renderTerminal({ ...full, view: ['skills'] }), /skill-off \(linked\) \(off\)/);
  assert.match(renderTerminal({ ...full, view: ['plugins'] }), /plug-off@mk \(off\), plug-on@mk\n/);
  assert.match(renderMarkdown(full), /server-off \\\(off\\\)/);
  assert.match(renderHtml(full), /<td>server-off \(off\)<\/td>/);
  assert.equal(JSON.parse(renderJson(full)).tools[0].components[0].disabled, true);
});

test('findings are ordered by severity, folded in the terminal, and show their fix', () => {
  const finding = (severity: 'info' | 'warning' | 'error', message: string, findingPath?: string, suggestion?: string) => ({
    code: message,
    severity,
    message,
    toolIds: ['herdr'],
    path: findingPath,
    suggestion,
  });
  const findings = [
    finding('info', 'Note'),
    finding('info', 'Note'),
    finding('warning', 'Dead', '/home/a/one', 'Remove <it>.'),
    finding('error', 'Broken'),
    finding('warning', 'Dead', '/home/a/two', 'Remove <it>.'),
  ];
  const sample: Report = { ...report, findings };
  const text = renderTerminal(sample, true);
  assert.ok(
    text.includes(
      [
        'Findings: 5',
        '  error    Herdr: Broken',
        '  warning  Herdr: Dead (2)',
        '             ~/one',
        '             ~/two',
        '             Fix: Remove <it>.',
        '  info     Herdr: Note (2)',
        '',
      ].join('\n'),
    ),
    text,
  );
  const markdown = renderMarkdown(sample);
  assert.match(markdown, /\| Severity \| Tool \| Finding \| Path \| Fix \|/);
  assert.match(markdown, /\| warning \| Herdr \| Dead \| ~\/one \| Remove &lt;it&gt;\. \|/);
  assert.match(renderHtml(sample), /<td>~\/two<\/td><td>Remove &lt;it&gt;\.<\/td>/);
  for (const output of [markdown, renderHtml(sample)])
    assert.ok(output.indexOf('Broken') < output.indexOf('Dead') && output.indexOf('Dead') < output.indexOf('Note'));
  assert.deepEqual(
    JSON.parse(renderJson(sample)).findings.map((f: { message: string }) => f.message),
    ['Note', 'Note', 'Dead', 'Broken', 'Dead'],
  );
});

test('--audit shows the Node.js installs in a full report only', () => {
  const install = (version: string) => ({ manager: 'fnm' as const, version, path: `/home/a/fnm/${version}` });
  const node = {
    current: { manager: 'fnm' as const, version: 'v24.0.0', path: '/run/fnm_multishells/1/bin/node' },
    installs: [
      { ...install('v22.0.0'), active: false, managerFound: false, tools: [{ id: 'herdr', version: '1.0.0' }, { id: 'gone' }] },
      { ...install('v24.0.0'), active: true },
    ],
  };
  const full = renderTerminal({ ...report, node }, true);
  assert.ok(
    full.includes(
      [
        'Node.js: v24.0.0 runs this scan, from fnm (/run/fnm_multishells/1/bin/node)',
        '  - fnm v22.0.0  ~/fnm/v22.0.0 (fnm not found)',
        '      npm tools: Herdr 1.0.0, gone',
        '  - fnm v24.0.0  ~/fnm/v24.0.0 (runs this scan, on PATH)',
        '',
      ].join('\n'),
    ),
    full,
  );
  assert.doesNotMatch(renderTerminal({ ...report, node }), /Node\.js/);
  assert.doesNotMatch(renderTerminal({ ...report, node, view: ['agents'] }, true), /Node\.js/);
  assert.deepEqual(JSON.parse(renderJson({ ...report, node })).node, node);
});

test('a path in the home folder is shortened on Windows too', () => {
  const home = 'C:\\Users\\a';
  const finding = { ...report.findings[0], path: `${home}\\.codex\\config.toml` };
  const text = renderTerminal({ ...report, scope: { ...report.scope, home }, findings: [finding] }, true);
  assert.ok(text.includes('(~\\.codex\\config.toml)'), text);
});
