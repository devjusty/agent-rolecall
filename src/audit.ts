import type { Comparison, Finding, Tool } from './model.js';

const managedLayouts = [
  { source: 'npm', path: /[\\/]lib[\\/]node_modules[\\/]/ },
  { source: 'pnpm', path: /[\\/]global[\\/]/ },
] as const;

export function audit(tools: Tool[], findings: Finding[]): Finding[] {
  const confirmedPackages = new Set(tools.filter(tool => tool.evidence.some(item => item.kind === 'package')).map(tool => tool.id));
  // npm/pnpm "not probed" findings are moot when managed.ts already read that manager's globals from disk.
  const managedCovered = new Set<string>(
    tools.flatMap(tool =>
      tool.evidence
        .filter(item => item.detector === 'managed')
        .flatMap(item => managedLayouts.filter(layout => tool.installSources.includes(layout.source) && layout.path.test(item.path)))
        .map(layout => layout.source),
    ),
  );
  const output = findings.filter(finding => {
    if (finding.code === 'ambiguous-executable' && finding.toolId && confirmedPackages.has(finding.toolId)) return false;
    if (finding.code === 'package-source-unavailable' && finding.message.includes('not probed')) {
      const manager = finding.message.split(' ')[0];
      if (managedCovered.has(manager)) return false;
    }
    return true;
  });
  for (const tool of tools) {
    const seen = new Set<string>();
    tool.components = tool.components.filter(component => {
      const key = `${component.kind}\0${component.name}\0${component.referencedPath || component.source.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    output.push(
      ...tool.components
        .filter(component => component.status === 'missing' && ['hook', 'skill'].includes(component.kind))
        .map(
          (component): Finding => ({
            code: 'missing-reference',
            kinds: [component.kind],
            severity: 'warning',
            message: `Referenced ${component.kind} is missing`,
            toolId: tool.id,
            path: component.referencedPath,
          }),
        ),
    );
  }
  return output.sort((a, b) => `${a.toolId || ''}:${a.code}:${a.path || ''}`.localeCompare(`${b.toolId || ''}:${b.code}:${b.path || ''}`));
}

export function compare(tools: Tool[], findings: Finding[]): Comparison {
  return {
    tools: tools
      .map(tool => ({
        id: tool.id,
        installed: tool.installed,
        footprint: tool.footprint,
        capabilities: [...tool.capabilities].sort(),
        findings: {
          info: findings.filter(finding => finding.toolId === tool.id && finding.severity === 'info').length,
          warning: findings.filter(finding => finding.toolId === tool.id && finding.severity === 'warning').length,
          error: findings.filter(finding => finding.toolId === tool.id && finding.severity === 'error').length,
        },
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}
