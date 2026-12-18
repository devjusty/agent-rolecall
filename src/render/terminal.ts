import type { Report, Tool } from '../model.js';

function via(tool: Tool): string {
  if (tool.installSources.length) return ` via ${tool.installSources.join(', ')}`;
  const executables = [...new Set(tool.evidence.filter(item => item.kind === 'executable').map(item => item.path))];
  return executables.length ? ` via ${executables.join(', ')}` : '';
}

function line(tool: Tool, expanded: boolean): string {
  const plugins = [...new Set(tool.components.filter(c => c.kind === 'plugin').map(c => c.name))].sort();
  const counts = !expanded ? [] : (['skill', 'hook'] as const)
    .map(kind => [kind, tool.components.filter(c => c.kind === kind).length] as const)
    .filter(([, n]) => n).map(([kind, n]) => `${kind[0].toUpperCase()}${kind.slice(1)}s: ${n}`);
  return `- ${tool.name} (${tool.status})${via(tool)}${counts.length ? `\n  ${counts.join(', ')}` : ''}${plugins.length ? `\n  Plugins: ${plugins.join(', ')}` : ''}`;
}

export function renderTerminal(report: Report, expanded = false): string {
  const agents = report.tools.filter(tool => tool.category === 'agent');
  const developers = report.tools.filter(tool => tool.category === 'developer-tool');
  const lines = [
    'Agent Inventory', `Scope: ${report.scope.home} + ${report.scope.cwd}`, '',
    'Agents', ...(agents.length ? agents.map(tool => line(tool, expanded)) : ['- None detected']), '',
    'Developer tools', ...(developers.length ? developers.map(tool => line(tool, expanded)) : ['- None detected']), '',
    `Findings: ${report.findings.length}`,
  ];
  if (expanded) lines.push(...report.findings.map(finding =>
    `- ${finding.severity.toUpperCase()} ${finding.toolId || 'scan'}: ${finding.message}${finding.path ? ` (${finding.path})` : ''}`));
  return `${lines.join('\n')}\n`;
}
