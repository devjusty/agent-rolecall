import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audit, compare, mergeFindings } from '../src/audit.js';
import type { Adapter, Evidence, Finding, Report, ScanContext, Tool } from '../src/model.js';
import { sanitizeReport } from '../src/redact.js';
import { scan } from '../src/scan.js';

const source: Evidence = {
  path: '/home/a/.claude/settings.json',
  detector: 'claude-code',
  confidence: 'confirmed',
  scope: 'user',
  kind: 'config',
};
const agent: Tool = {
  id: 'claude-code',
  name: 'Claude Code',
  category: 'agent',
  installed: false,
  footprint: true,
  evidence: [source],
  components: [
    { kind: 'skill', name: 'review', source, status: 'missing', referencedPath: '/home/a/.claude/skills/review' },
    { kind: 'skill', name: 'review', source, status: 'missing', referencedPath: '/home/a/.claude/skills/review' },
  ],
  capabilities: ['hooks', 'skills'],
  installSources: [],
};

test('audits missing references, deduplicates components, and compares without config values', async () => {
  const findings = audit(
    [agent],
    [{ code: 'malformed-config', severity: 'warning', message: 'Malformed configuration', toolId: 'claude-code' }],
  );
  assert.ok(findings.some(item => item.code === 'missing-reference'));
  const comparison = compare(
    [agent, { ...agent, id: 'herdr', category: 'developer-tool', capabilities: [], installed: true, footprint: false }],
    mergeFindings(findings),
  );
  assert.deepEqual(
    comparison.tools.map(tool => tool.id),
    ['claude-code', 'herdr'],
  );
  assert.deepEqual(comparison.tools[0].capabilities, ['hooks', 'skills']);
  assert.equal(comparison.tools[0].installed, false);
  assert.equal(comparison.tools[0].footprint, true);
  assert.equal(comparison.tools[0].findings.warning, 2);
  const context = { home: '/home/a', cwd: '/work', platform: 'linux', env: {}, fs: {}, probe: {} } as ScanContext;
  const adapter: Adapter = {
    id: 'claude-code',
    async scan() {
      return { tools: [agent], findings: [] };
    },
  };
  const report = await scan(context, [adapter]);
  assert.equal(report.tools[0].components.length, 1);
  assert.equal(report.comparison.tools[0].findings.warning, 1);
});

test('findings about one path from several tools merge into one; path-less findings stay apart', () => {
  const findings = mergeFindings([
    {
      code: 'malformed-config',
      severity: 'warning',
      message: 'Configuration is malformed',
      toolId: 'grok',
      path: '/h/.cursor/mcp.json',
      kinds: ['mcp'],
    },
    {
      code: 'malformed-config',
      severity: 'warning',
      message: 'Configuration is malformed',
      toolId: 'cursor',
      path: '/h/.cursor/mcp.json',
      kinds: ['hook'],
    },
    {
      code: 'malformed-config',
      severity: 'warning',
      message: 'Configuration is malformed',
      toolId: 'cursor-agent',
      path: '/h/.cursor/mcp.json',
    },
    {
      code: 'malformed-config',
      severity: 'warning',
      message: 'Configuration is malformed',
      toolId: 'cursor',
      path: '/h/.cursor/hooks.json',
    },
    { code: 'malformed-package-metadata', severity: 'warning', message: 'npm returned an invalid package entry' },
    { code: 'malformed-package-metadata', severity: 'warning', message: 'npm returned an invalid package entry' },
  ]);
  assert.deepEqual(
    findings.map(f => [f.path ?? null, f.toolIds ?? null, f.kinds ?? null]),
    [
      [null, null, null],
      [null, null, null],
      ['/h/.cursor/hooks.json', ['cursor'], null],
      ['/h/.cursor/mcp.json', ['cursor', 'cursor-agent', 'grok'], ['mcp', 'hook']],
    ],
  );
  const counts = compare([{ ...agent, id: 'cursor-agent' }], findings).tools[0].findings;
  assert.equal(counts.warning, 1);
});

test('removes credential values, command strings and sensitive path segments before rendering', () => {
  const report: Report = {
    schemaVersion: 1,
    generatedAt: '',
    scope: { home: '/home/a', cwd: '/work', platform: 'linux' },
    tools: [
      {
        ...agent,
        name: 'API_KEY=topsecret',
        evidence: [{ ...source, path: '/home/a/.env?token=topsecret' }],
        components: [
          {
            kind: 'hook',
            name: 'curl --header Authorization:Bearer topsecret',
            source,
            referencedPath: 'https://user:topsecret@example.com/script',
          },
        ],
      },
    ],
    findings: [{ code: 'secret', severity: 'warning', message: 'sk-topsecret', path: '/work/token=topsecret' }],
    comparison: { tools: [] },
  };
  const safe = JSON.stringify(sanitizeReport(report));
  assert.equal(safe.includes('topsecret'), false);
  assert.ok(safe.includes('[REDACTED]'));
  assert.equal(safe.includes('curl --header'), false);
});

test('redacts unknown URL credential parameter names in all report strings', () => {
  const report: Report = {
    schemaVersion: 1,
    generatedAt: '',
    scope: { home: '/home/a', cwd: '/work', platform: 'linux' },
    tools: [{ ...agent, name: 'https://example.invalid/?access_token=CANARY', components: [] }],
    findings: [],
    comparison: { tools: [] },
  };
  assert.equal(JSON.stringify(sanitizeReport(report)).includes('CANARY'), false);
});

test('mise global-prefix evidence does not imply npm inventory coverage', () => {
  const miseTool: Tool = {
    ...agent,
    id: 'opencode',
    name: 'OpenCode',
    components: [],
    evidence: [
      {
        ...source,
        path: '/home/a/.local/share/mise/installs/npm-opencode-ai/1.0.0/lib/node_modules/opencode-ai/package.json',
        detector: 'managed',
        kind: 'package',
      },
    ],
    installSources: ['mise'],
  };
  const npmUnavailable: Finding = {
    code: 'package-source-unavailable',
    severity: 'info',
    message: 'npm not probed (not in trusted dirs)',
  };

  assert.deepEqual(audit([miseTool], [npmUnavailable]), [npmUnavailable]);
});
