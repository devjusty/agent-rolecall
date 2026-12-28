import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare } from '../src/comparison.js';
import type { Component, Finding, Report, Tool } from '../src/model.js';
import { type FocusFlag, focusReport } from '../src/view.js';

const source = { path: '/p', detector: 'x', confidence: 'confirmed' as const, scope: 'user' as const, kind: 'config' as const };
const component = (kind: Component['kind'], name: string): Component => ({ kind, name, source });
const tool = (id: string, category: Tool['category'], components: Component[]): Tool => ({
  id,
  name: id,
  category,
  installed: true,
  footprint: true,
  evidence: [source],
  components,
  capabilities: [],
  installSources: [],
});

function sample(): Report {
  const tools = [
    tool('claude-code', 'agent', [component('skill', 'review'), component('mcp', 'fallow'), component('plugin', 'caveman')]),
    tool('crush', 'agent', []),
    tool('herdr', 'developer-tool', []),
  ];
  const findings: Finding[] = [
    { code: 'malformed-config', severity: 'warning', message: 'm', toolIds: ['crush'], kinds: ['mcp', 'lsp', 'plugin', 'hook'] },
    { code: 'ambiguous-executable', severity: 'info', message: 'a', toolIds: ['herdr'] },
    { code: 'adapter-error', severity: 'error', message: 'e' },
  ];
  return {
    schemaVersion: 1,
    generatedAt: '2026-12-22T00:00:00Z',
    scope: { home: '/h', cwd: '/w', platform: 'linux' },
    tools,
    findings,
    comparison: compare(tools, findings),
  };
}

const view = (...flags: FocusFlag[]) => new Set(flags);
const ids = (report: Report) => report.tools.map(t => t.id);
const codes = (report: Report) => report.findings.map(f => f.code);
const kindsOf = (report: Report, id: string) => report.tools.find(t => t.id === id)?.components.map(c => c.kind);

test('empty view returns the report unchanged', () => {
  const report = sample();
  const result = focusReport(report, view());
  assert.equal(result, report);
  assert.equal('view' in result, false);
});

test('--agents keeps agents with all components', () => {
  const result = focusReport(sample(), view('agents'));
  assert.deepEqual(ids(result), ['claude-code', 'crush']);
  assert.deepEqual(kindsOf(result, 'claude-code'), ['skill', 'mcp', 'plugin']);
  assert.deepEqual(result.view, ['agents']);
  assert.deepEqual(codes(result), ['malformed-config', 'adapter-error']);
});

test('--developer-tools shows tool-level findings for developer tools', () => {
  const result = focusReport(sample(), view('developer-tools'));
  assert.deepEqual(ids(result), ['herdr']);
  assert.deepEqual(codes(result), ['ambiguous-executable', 'adapter-error']);
  assert.deepEqual(
    result.comparison.tools.map(t => t.id),
    ['herdr'],
  );
});

test('--mcp keeps tools with mcp components or mcp-tagged findings', () => {
  const result = focusReport(sample(), view('mcp'));
  assert.deepEqual(ids(result), ['claude-code', 'crush']);
  assert.deepEqual(kindsOf(result, 'claude-code'), ['mcp']);
  assert.deepEqual(kindsOf(result, 'crush'), []);
  assert.deepEqual(codes(result), ['malformed-config', 'adapter-error']);
});

test('--agents --skills narrows both ways', () => {
  const result = focusReport(sample(), view('skills', 'agents'));
  assert.deepEqual(ids(result), ['claude-code']);
  assert.deepEqual(kindsOf(result, 'claude-code'), ['skill']);
  assert.deepEqual(result.view, ['agents', 'skills']);
  assert.deepEqual(codes(result), ['adapter-error']);
});

test('--skills --mcp unions component kinds', () => {
  const result = focusReport(sample(), view('skills', 'mcp'));
  assert.deepEqual(kindsOf(result, 'claude-code'), ['skill', 'mcp']);
});

test('--agents --developer-tools keeps every tool', () => {
  const report = sample();
  const result = focusReport(report, view('developer-tools', 'agents'));
  assert.deepEqual(ids(result), ids(report));
  assert.deepEqual(result.view, ['agents', 'developer-tools']);
  assert.equal(result.findings.length, report.findings.length);
});

test('a view with no matches keeps only scan-wide findings', () => {
  const result = focusReport(sample(), view('hooks', 'developer-tools'));
  assert.deepEqual(ids(result), []);
  assert.deepEqual(codes(result), ['adapter-error']);
  assert.deepEqual(result.comparison.tools, []);
});

test('focusReport does not mutate its input', () => {
  const report = sample();
  const before = structuredClone(report);
  focusReport(report, view('agents', 'skills'));
  assert.deepEqual(report, before);
});

test('findings for tools missing from the report survive component views', () => {
  const report = sample();
  report.findings.push(
    { code: 'unreadable-config', severity: 'warning', message: 'u', toolIds: ['codex'], kinds: ['mcp', 'lsp', 'plugin', 'hook'] },
    { code: 'unreadable-config', severity: 'warning', message: 'v', toolIds: ['vscode'], kinds: ['mcp'] },
  );
  const mcp = focusReport(report, view('mcp'));
  assert.deepEqual(
    mcp.findings.filter(f => f.code === 'unreadable-config').map(f => f.toolIds?.[0]),
    ['codex', 'vscode'],
  );
  // codex is a catalog agent only; vscode is not in the catalog, so its category is unknown and it is kept.
  const devTools = focusReport(report, view('developer-tools', 'mcp'));
  assert.deepEqual(
    devTools.findings.filter(f => f.code === 'unreadable-config').map(f => f.toolIds?.[0]),
    ['vscode'],
  );
  assert.equal(
    focusReport(report, view('skills')).findings.some(f => f.toolIds?.includes('codex')),
    false,
  );
});

test('a tool with a second category passes both tool flags', () => {
  const base = sample();
  const tools: Tool[] = [...base.tools, { ...tool('warp', 'agent', [component('mcp', 'w')]), alsoCategory: 'developer-tool' }];
  const report = { ...base, tools, comparison: compare(tools, base.findings) };
  assert.deepEqual(ids(focusReport(report, view('agents'))), ['claude-code', 'crush', 'warp']);
  assert.deepEqual(ids(focusReport(report, view('developer-tools'))), ['herdr', 'warp']);
  assert.deepEqual(ids(focusReport(report, view('agents', 'developer-tools'))), ['claude-code', 'crush', 'herdr', 'warp']);
  assert.deepEqual(ids(focusReport(report, view('developer-tools', 'mcp'))), ['warp']);
});

test('a finding for an unlisted tool follows its second category', () => {
  const report = sample();
  report.findings = [{ code: 'malformed-config', severity: 'warning', message: 'm', toolIds: ['warp'], kinds: ['mcp'] }];
  assert.deepEqual(codes(focusReport(report, view('agents'))), ['malformed-config']);
  assert.deepEqual(codes(focusReport(report, view('developer-tools'))), ['malformed-config']);
});
