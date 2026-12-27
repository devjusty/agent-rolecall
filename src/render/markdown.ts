import type { Report, Tool } from '../model.js';
import {
  alsoNote,
  friendlyTime,
  offLabel,
  orderedFindings,
  shownCategory,
  statusLabel,
  summaryLine,
  tilde,
  toolNamer,
  viewLine,
  visibleSections,
} from './shared.js';

function cell(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/\\/g, '\\\\')
    .replace(/[|`!()[\]]/g, '\\$&')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\r\n]+/g, ' ');
}
function rows(tools: Tool[], report: Report): string[] {
  return tools.length
    ? tools.map(
        tool =>
          `| ${cell(tool.name)} | ${cell(statusLabel(tool) + alsoNote(tool, report))} | ${cell(tool.installSources.join(', ') || '—')} |`,
      )
    : ['| None detected | — | — |'];
}

export function renderMarkdown(report: Report): string {
  const nameOf = toolNamer(report);
  const home = (path: string): string => cell(tilde(path, report.scope.home));
  const agents = report.tools.filter(tool => shownCategory(tool, report) === 'agent');
  const developers = report.tools.filter(tool => shownCategory(tool, report) === 'developer-tool');
  const components = report.tools.flatMap(tool => tool.components.map(c => [tool, c] as const));
  const visible = visibleSections(report);
  const view = viewLine(report);
  const toolTable = (title: string, tools: Tool[]): string[] => [
    `## ${title} (${tools.length})`,
    '| Tool | Status | Install sources |',
    '| --- | --- | --- |',
    ...rows(tools, report),
    '',
  ];
  // Component views show only the Components and Findings tables.
  const comparison = visible.components.length
    ? []
    : [
        `## Comparison (${report.comparison.tools.length})`,
        '| Tool | Presence | Capabilities | Info | Warning | Error |',
        '| --- | --- | --- | ---: | ---: | ---: |',
        ...report.comparison.tools.map(
          item =>
            `| ${cell(nameOf(item.id))} | ${cell(statusLabel(item))} | ${cell(item.capabilities.join(', ') || '—')} | ${item.findings.info} | ${item.findings.warning} | ${item.findings.error} |`,
        ),
        '',
      ];
  return [
    '# Agent Rolecall',
    '',
    `Generated: ${cell(friendlyTime(report.generatedAt))}`,
    `Scope: ${cell(report.scope.home)} + ${cell(report.scope.cwd)}`,
    ...(view ? [cell(view)] : []),
    '',
    `Summary: ${summaryLine(report)}`,
    '',
    ...(visible.agents ? toolTable('Agents', agents) : []),
    ...(visible.developerTools ? toolTable('Developer tools', developers) : []),
    `## Components (${components.length})`,
    '| Tool | Scope | Kind | Name | Path |',
    '| --- | --- | --- | --- | --- |',
    ...components.map(
      ([tool, c]) =>
        `| ${cell(tool.name)} | ${c.source.scope} | ${c.kind} | ${cell(offLabel(c))} | ${home(c.referencedPath || c.source.path)} |`,
    ),
    '',
    ...comparison,
    `## Findings (${report.findings.length})`,
    '| Severity | Tool | Finding | Path | Fix |',
    '| --- | --- | --- | --- | --- |',
    ...orderedFindings(report).map(
      finding =>
        `| ${finding.severity} | ${cell(finding.toolIds ? finding.toolIds.map(nameOf).join(', ') : 'scan')} | ${cell(finding.message)} | ${finding.path ? home(finding.path) : '—'} | ${cell(finding.suggestion ?? '—')} |`,
    ),
    '',
  ].join('\n');
}
