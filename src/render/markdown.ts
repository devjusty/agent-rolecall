import type { Report, Tool } from '../model.js';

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
    ? tools.map(tool => `| ${cell(tool.name)} | ${tool.status} | ${cell(tool.installSources.join(', ') || '—')} |`)
    : ['| None detected | — | — |'];
}

export function renderMarkdown(report: Report): string {
  return [
    '# Agent Inventory',
    '',
    `Generated: ${cell(report.generatedAt)}`,
    `Scope: ${cell(report.scope.home)} + ${cell(report.scope.cwd)}`,
    '',
    '## Agents',
    '| Tool | Status | Install sources |',
    '| --- | --- | --- |',
    ...rows(report.tools.filter(tool => tool.category === 'agent')),
    '',
    '## Developer tools',
    '| Tool | Status | Install sources |',
    '| --- | --- | --- |',
    ...rows(report.tools.filter(tool => tool.category === 'developer-tool')),
    '',
    '## Components',
    '| Tool | Kind | Name | Path |',
    '| --- | --- | --- | --- |',
    ...report.tools.flatMap(tool =>
      tool.components.map(c => `| ${cell(tool.name)} | ${c.kind} | ${cell(c.name)} | ${cell(c.referencedPath || c.source.path)} |`),
    ),
    '',
    '## Comparison',
    '| Tool | Presence | Capabilities | Info | Warning | Error |',
    '| --- | --- | --- | ---: | ---: | ---: |',
    ...report.comparison.tools.map(
      item =>
        `| ${cell(item.id)} | ${item.status} | ${cell(item.capabilities.join(', ') || '—')} | ${item.findings.info} | ${item.findings.warning} | ${item.findings.error} |`,
    ),
    '',
    '## Findings',
    '| Severity | Tool | Finding | Path |',
    '| --- | --- | --- | --- |',
    ...report.findings.map(
      finding => `| ${finding.severity} | ${cell(finding.toolId || 'scan')} | ${cell(finding.message)} | ${cell(finding.path || '—')} |`,
    ),
    '',
  ].join('\n');
}
