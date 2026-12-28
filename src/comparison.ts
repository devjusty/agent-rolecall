import type { Comparison, Finding, Tool } from './model.js';

const count = (findings: Finding[], id: string, severity: Finding['severity']) =>
  findings.filter(finding => finding.toolIds?.includes(id) && finding.severity === severity).length;

export function compare(tools: Tool[], findings: Finding[]): Comparison {
  return {
    tools: tools
      .map(tool => ({
        id: tool.id,
        installed: tool.installed,
        footprint: tool.footprint,
        capabilities: [...tool.capabilities].sort(),
        findings: {
          info: count(findings, tool.id, 'info'),
          warning: count(findings, tool.id, 'warning'),
          error: count(findings, tool.id, 'error'),
        },
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}
