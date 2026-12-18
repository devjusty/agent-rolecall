import type { Comparison, Finding, Tool } from './model.js';

export function audit(tools: Tool[], findings: Finding[]): Finding[] {
  const confirmedPackages = new Set(tools.filter(tool => tool.evidence.some(item => item.kind === 'package')).map(tool => tool.id));
  const output = findings.filter(finding =>
    !(finding.code === 'ambiguous-executable' && finding.toolId && confirmedPackages.has(finding.toolId)));
  for (const tool of tools) {
    const seen = new Set<string>();
    tool.components = tool.components.filter(component => {
      const key = `${component.kind}\0${component.name}\0${component.referencedPath || component.source.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    for (const component of tool.components) {
      if (component.status === 'missing' && ['hook', 'skill'].includes(component.kind)) {
        output.push({ code: 'missing-reference', severity: 'warning',
          message: `Referenced ${component.kind} is missing`, toolId: tool.id, path: component.referencedPath });
      }
    }
  }
  return output.sort((a, b) => `${a.toolId || ''}:${a.code}:${a.path || ''}`.localeCompare(`${b.toolId || ''}:${b.code}:${b.path || ''}`));
}

export function compare(tools: Tool[], findings: Finding[]): Comparison {
  return { tools: tools.map(tool => ({
    id: tool.id, status: tool.status, capabilities: [...tool.capabilities].sort(),
    findings: {
      info: findings.filter(finding => finding.toolId === tool.id && finding.severity === 'info').length,
      warning: findings.filter(finding => finding.toolId === tool.id && finding.severity === 'warning').length,
      error: findings.filter(finding => finding.toolId === tool.id && finding.severity === 'error').length,
    },
  })).sort((a, b) => a.id.localeCompare(b.id)) };
}
