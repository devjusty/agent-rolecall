import type { Report, Tool } from '../model.js';
import { friendlyTime, statusLabel, summaryLine, tilde, toolNamer } from './shared.js';

function cell(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/\\/g, '\\\\')
    .replace(/[|`!()[\]]/g, '\\$&')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\r\n]+/g, ' ');
}
function rows(tools: Tool[]): string[] {
  return tools.length
    ? tools.map(tool => `| ${cell(tool.name)} | ${cell(statusLabel(tool))} | ${cell(tool.installSources.join(', ') || '—')} |`)
    : ['| None detected | — | — |'];
}

export function renderMarkdown(report: Report): string {
  const nameOf = toolNamer(report);
  const home = (path: string): string => cell(tilde(path, report.scope.home));
  const agents = report.tools.filter(tool => tool.category === 'agent');
  const developers = report.tools.filter(tool => tool.category === 'developer-tool');
  const components = report.tools.flatMap(tool => tool.components.map(c => [tool, c] as const));
  return [
    '# Agent Inventory',
    '',
    `Generated: ${cell(friendlyTime(report.generatedAt))}`,
    `Scope: ${cell(report.scope.home)} + ${cell(report.scope.cwd)}`,
    '',
    `Summary: ${summaryLine(report)}`,
    '',
    `## Agents (${agents.length})`,
    '| Tool | Status | Install sources |',
    '| --- | --- | --- |',
    ...rows(agents),
    '',
    `## Developer tools (${developers.length})`,
    '| Tool | Status | Install sources |',
    '| --- | --- | --- |',
    ...rows(developers),
    '',
    `## Components (${components.length})`,
    '| Tool | Scope | Kind | Name | Path |',
    '| --- | --- | --- | --- | --- |',
    ...components.map(
      ([tool, c]) =>
        `| ${cell(tool.name)} | ${c.source.scope} | ${c.kind} | ${cell(c.name)} | ${home(c.referencedPath || c.source.path)} |`,
    ),
    '',
    `## Comparison (${report.comparison.tools.length})`,
    '| Tool | Presence | Capabilities | Info | Warning | Error |',
    '| --- | --- | --- | ---: | ---: | ---: |',
    ...report.comparison.tools.map(
      item =>
        `| ${cell(nameOf(item.id))} | ${cell(statusLabel(item))} | ${cell(item.capabilities.join(', ') || '—')} | ${item.findings.info} | ${item.findings.warning} | ${item.findings.error} |`,
    ),
    '',
    `## Findings (${report.findings.length})`,
    '| Severity | Tool | Finding | Path |',
    '| --- | --- | --- | --- |',
    ...report.findings.map(
      finding =>
        `| ${finding.severity} | ${cell(finding.toolId ? nameOf(finding.toolId) : 'scan')} | ${cell(finding.message)} | ${finding.path ? home(finding.path) : '—'} |`,
    ),
    '',
  ].join('\n');
}
