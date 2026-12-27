import { duplicateFindings } from './duplicates.js';
import type { AdapterFinding, Comparison, Evidence, Finding, NodeOrigin, Tool } from './model.js';

// `nvm v18.19.0`, or `system` for the probed npm.
export function nodeLabel(node: NodeOrigin): string {
  return node.version ? `${node.manager} ${node.version}` : node.manager;
}

// A tool installed with npm only in Node.js installs whose global bin folder is not on PATH, and with no launcher found.
function notOnPath(tool: Tool): AdapterFinding | undefined {
  const installs = tool.evidence.filter((item): item is Evidence & { node: NodeOrigin } => item.node !== undefined);
  if (!installs.length || installs.some(item => item.node.active !== false)) return undefined;
  if (tool.evidence.some(item => item.kind === 'executable')) return undefined;
  const labels = [...new Set(installs.map(item => nodeLabel(item.node)))];
  return {
    code: 'package-not-on-path',
    severity: 'info',
    message: `Installed with npm only in Node.js installs whose global bin folder is not on PATH (${labels.join(', ')})`,
    toolId: tool.id,
    path: installs[0].path,
  };
}

const managedLayouts = [
  { source: 'npm', path: /[\\/]lib[\\/]node_modules[\\/]/ },
  { source: 'pnpm', path: /[\\/]global[\\/]/ },
] as const;

// `covered`: package managers whose globals were read from disk. `versions`: every version found for a tool, by id.
type ScanFacts = { covered?: string[]; versions?: Map<string, Set<string>>; pathDirs?: string[] };

export function audit(
  tools: Tool[],
  findings: AdapterFinding[],
  { covered = [], versions = new Map(), pathDirs = [] }: ScanFacts = {},
): AdapterFinding[] {
  const confirmedPackages = new Set(tools.filter(tool => tool.evidence.some(item => item.kind === 'package')).map(tool => tool.id));
  // npm/pnpm "not probed" findings are moot when managed.ts already read that manager's globals from disk: it says so
  // (`covered`), or a tool it found there shows it.
  const managedCovered = new Set<string>([
    ...covered,
    ...tools.flatMap(tool =>
      tool.evidence
        .filter(item => item.detector === 'managed')
        .flatMap(item => managedLayouts.filter(layout => tool.installSources.includes(layout.source) && layout.path.test(item.path)))
        .map(layout => layout.source),
    ),
  ]);
  const output = findings.filter(finding => {
    if (finding.code === 'ambiguous-executable' && finding.toolId && confirmedPackages.has(finding.toolId)) return false;
    if (finding.code === 'package-source-unavailable' && finding.message.includes('not probed')) {
      const manager = finding.message.split(' ')[0];
      if (managedCovered.has(manager)) return false;
    }
    return true;
  });
  for (const tool of tools) {
    const hidden = notOnPath(tool);
    if (hidden) output.push(hidden);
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
          (component): AdapterFinding => ({
            code: 'missing-reference',
            kinds: [component.kind],
            severity: 'warning',
            message: `Referenced ${component.kind} is missing`,
            toolId: tool.id,
            path: component.referencedPath,
          }),
        ),
      ...duplicateFindings(tool, { versions: versions.get(tool.id) ?? new Set(), pathDirs }),
    );
  }
  return output;
}

// One finding per problem: identical findings about the same path raised for several tools (a shared file they all
// read is malformed, a skill link several agents share is broken) become one finding whose `toolIds` lists every tool.
// Findings without a path are kept apart: equal messages there can be separate problems (e.g. two invalid entries).
export function mergeFindings(findings: AdapterFinding[]): Finding[] {
  const merged = new Map<string, Finding>();
  for (const [index, { toolId, ...finding }] of findings.entries()) {
    const key = finding.path ? [finding.code, finding.severity, finding.message, finding.path].join('\0') : String(index);
    const entry = merged.get(key) ?? { ...finding };
    if (toolId) entry.toolIds = [...new Set([...(entry.toolIds ?? []), toolId])].sort();
    if (finding.kinds) entry.kinds = [...new Set([...(entry.kinds ?? []), ...finding.kinds])];
    merged.set(key, entry);
  }
  const order = (f: Finding) => `${f.toolIds?.[0] ?? ''}:${f.code}:${f.path ?? ''}`;
  return [...merged.values()].sort((a, b) => order(a).localeCompare(order(b)));
}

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
