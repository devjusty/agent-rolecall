import type { Report, Tool } from '../model.js';

function via(tool: Tool): string {
  if (tool.installSources.length) return ` via ${tool.installSources.join(', ')}`;
  const executables = [...new Set(tool.evidence.filter(item => item.kind === 'executable').map(item => item.path))];
  return executables.length ? ` via ${executables.join(', ')}` : '';
}

function line(tool: Tool): string {
  return `- ${tool.name} (${tool.status})${via(tool)}`;
}

export function renderTerminal(report: Report, expanded = false): string {
  const agents = report.tools.filter(tool => tool.category === 'agent');
  const developers = report.tools.filter(tool => tool.category === 'developer-tool');
  const lines = [
    'Agent Inventory', `Scope: ${report.scope.home} + ${report.scope.cwd}`, '',
    'Agents', ...(agents.length ? agents.map(line) : ['- None detected']), '',
    'Developer tools', ...(developers.length ? developers.map(line) : ['- None detected']), '',
    `Findings: ${report.findings.length}`,
  ];
  if (expanded) lines.push(...report.findings.map(finding =>
    `- ${finding.severity.toUpperCase()} ${finding.toolId || 'scan'}: ${finding.message}${finding.path ? ` (${finding.path})` : ''}`));
  return `${lines.join('\n')}\n`;
}
