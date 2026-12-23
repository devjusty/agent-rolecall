import { nodeLabel } from '../audit.js';
import type { Component, NodeOrigin, Report, Tool } from '../model.js';
import { basisText, summaryLine, tilde, toolNamer, viewLine, visibleSections } from './shared.js';

// `<indent><label>: a, b, c`, wrapped on item boundaries with a hanging indent when `width` is set.
function list(indent: string, label: string, items: string[], width?: number): string[] {
  const head = `${indent}${label}: `;
  if (!width) return [head + items.join(', ')];
  const pad = ' '.repeat(head.length);
  const out: string[] = [];
  let current = head;
  let empty = true;
  items.forEach((item, i) => {
    const piece = item + (i < items.length - 1 ? ',' : '');
    if (!empty && current.length + piece.length > width) {
      out.push(current.trimEnd());
      current = pad;
      empty = true;
    }
    current += `${piece} `;
    empty = false;
  });
  out.push(current.trimEnd());
  return out;
}

const nodeOrder = ['system', 'nvm', 'fnm', 'mise', 'asdf', 'nodenv', 'nvm-windows'];

// `npm (system, nvm v24.18.0 on PATH, fnm v20.11.0)`: the Node.js installs holding a tool's npm packages.
function npmSource(tool: Tool): string {
  const installs = new Map<string, { node: NodeOrigin; onPath: boolean }>();
  for (const { node } of tool.evidence) {
    if (!node) continue;
    const label = nodeLabel(node);
    installs.set(label, { node, onPath: installs.get(label)?.onPath || node.active === true });
  }
  if (!installs.size) return 'npm';
  const labels = [...installs.entries()]
    .sort(
      ([, a], [, b]) =>
        nodeOrder.indexOf(a.node.manager) - nodeOrder.indexOf(b.node.manager) ||
        (a.node.version ?? '').localeCompare(b.node.version ?? '', undefined, { numeric: true }),
    )
    .map(([label, { onPath }]) => (onPath ? `${label} on PATH` : label));
  return `npm (${labels.join(', ')})`;
}

function via(tool: Tool, home: string, expanded: boolean): string {
  if (tool.installSources.length) {
    return ` via ${tool.installSources.map(source => (expanded && source === 'npm' ? npmSource(tool) : source)).join(', ')}`;
  }
  const executables = [...new Set(tool.evidence.filter(item => item.kind === 'executable').map(item => item.path))];
  if (!executables.length) return '';
  return ` via ${tilde(executables[0], home)}${executables.length > 1 ? ` (+${executables.length - 1} more)` : ''}`;
}

// What a configured tool rests on, e.g. ": config, skills" or ": skills only".
function footprintBasis(tool: Tool): string {
  const text = basisText(tool.basis);
  return tool.footprint && text ? `: ${text}` : '';
}

// `[<label> ]<scope>[ (profile)]: names` per scope and profile, for name-only components such as MCP and LSP servers.
function scopedLines(tool: Tool, kind: Component['kind'], label: string, width?: number): string[] {
  const groups = new Map<string, { scope: string; profile?: string; names: Set<string> }>();
  for (const component of tool.components) {
    if (component.kind !== kind) continue;
    const key = `${component.source.scope}\0${component.profile ?? ''}`;
    const group = groups.get(key) ?? { scope: component.source.scope, profile: component.profile, names: new Set<string>() };
    group.names.add(component.name);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort(
      (a, b) =>
        ['user', 'project', 'system'].indexOf(a.scope) - ['user', 'project', 'system'].indexOf(b.scope) ||
        (a.profile ?? '').localeCompare(b.profile ?? ''),
    )
    .flatMap(group =>
      list('  ', `${label ? `${label} ` : ''}${group.scope}${group.profile ? ` (${group.profile})` : ''}`, [...group.names].sort(), width),
    );
}

function entry(tool: Tool, expanded: boolean, home: string, width?: number): string[] {
  const plugins = [...new Set(tool.components.filter(c => c.kind === 'plugin').map(c => c.name))].sort();
  const mcpLines = scopedLines(tool, 'mcp', 'MCP', width);
  const lspLines = scopedLines(tool, 'lsp', 'LSP', width);
  const counts = !expanded
    ? []
    : (['skill', 'hook'] as const)
        .map(kind => [kind, tool.components.filter(c => c.kind === kind).length] as const)
        .filter(([, n]) => n)
        .map(([kind, n]) => `${kind[0].toUpperCase()}${kind.slice(1)}s: ${n}`);
  return [
    `- ${tool.name} (${tool.installed ? 'installed' : 'not installed'}; ${tool.footprint ? `footprint${footprintBasis(tool)}` : 'no footprint'})${via(tool, home, expanded)}`,
    ...(counts.length ? [`  ${counts.join(', ')}`] : []),
    ...(plugins.length ? list('  ', 'Plugins', plugins, width) : []),
    ...mcpLines,
    ...lspLines,
  ];
}

// Marker for symlinked skills; plain skills get none.
function skillLabel(c: Tool['components'][number]): string {
  if (c.status === 'missing') return `${c.name} (${c.linkTarget ? 'broken link' : 'missing SKILL.md'})`;
  if (!c.linkTarget) return c.name;
  return `${c.name} (${c.status === 'present' ? 'linked' : 'unverified link'})`;
}

type ToolSkills = { groups: Map<string, Set<string>>; linked: number; refs: string[] };

function addSkill(result: ToolSkills, c: Component): void {
  const names = result.groups.get(c.source.scope) ?? new Set<string>();
  result.groups.set(c.source.scope, names);
  const label = skillLabel(c);
  if (!names.has(label)) {
    result.refs.push(c.referencedPath || `${c.source.path}/${c.name}`);
    if (c.linkTarget) result.linked++;
  }
  names.add(label);
}

// A tool's skill labels grouped by scope; `refs` holds one referenced path per distinct entry (for unique totals).
function collectSkills(tool: Tool): ToolSkills {
  const result: ToolSkills = { groups: new Map(), linked: 0, refs: [] };
  for (const c of tool.components) if (c.kind === 'skill') addSkill(result, c);
  return result;
}

function toolSkillLines(tool: Tool, skills: ToolSkills, width?: number): string[] {
  const lines = [`- ${tool.name} (${skills.refs.length}${skills.linked ? `, ${skills.linked} linked` : ''})`];
  for (const scope of ['user', 'project', 'system']) {
    const names = skills.groups.get(scope);
    if (names) lines.push(...list('  ', `${scope} (${names.size})`, [...names].sort(), width));
  }
  return lines;
}

// Per-tool skill breakdown: names grouped by scope; links, broken links and missing manifests flagged.
function skillSection(report: Report, width?: number): string[] {
  const lines: string[] = [];
  const unique = new Set<string>();
  let entries = 0;
  for (const tool of report.tools) {
    const skills = collectSkills(tool);
    if (!skills.groups.size) continue;
    lines.push(...toolSkillLines(tool, skills, width));
    entries += skills.refs.length;
    for (const ref of skills.refs) unique.add(ref);
  }
  const total = `Total: ${entries} skill ${entries === 1 ? 'entry' : 'entries'}, ${unique.size} unique`;
  return ['Skills', ...(lines.length ? [...lines, total] : ['- None detected'])];
}

const componentTitles: Record<Component['kind'], string> = {
  skill: 'Skills',
  plugin: 'Plugins',
  hook: 'Hooks',
  mcp: 'MCP servers',
  lsp: 'LSP servers',
  cli: 'CLI',
  config: 'Config',
};

// Tools that have findings about this kind but no entries of it (e.g. an unreadable config), so a
// focused section still names them instead of looking empty.
function findingOnlyLines(report: Report, kind: Component['kind']): string[] {
  const nameOf = toolNamer(report);
  const counts = new Map<string, number>();
  for (const finding of report.findings) {
    if (!finding.kinds?.includes(kind)) continue;
    for (const id of finding.toolIds ?? []) {
      const tool = report.tools.find(item => item.id === id);
      if (!tool?.components.some(c => c.kind === kind)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return [...counts].map(([id, n]) => `- ${nameOf(id)}: none listed; see findings (${n})`);
}

// One focused component section: each tool with that kind, then its names grouped by scope (and profile).
function componentSection(report: Report, kind: Component['kind'], width?: number): string[] {
  const extra = findingOnlyLines(report, kind);
  if (kind === 'skill') {
    const [title, ...lines] = skillSection(report, width);
    if (!extra.length) return [title, ...lines];
    return [title, ...(lines[0] === '- None detected' ? [] : lines), ...extra];
  }
  const lines = report.tools.flatMap(tool => {
    const scoped = scopedLines(tool, kind, '', width);
    return scoped.length ? [`- ${tool.name}`, ...scoped] : [];
  });
  lines.push(...extra);
  return [componentTitles[kind], ...(lines.length ? lines : ['- None detected'])];
}

// `width` (terminal columns) enables wrapping of long lists; omit it for unwrapped output (pipes, files).
// `report.view` (set by focus flags) decides which sections are shown.
export function renderTerminal(report: Report, expanded = false, width?: number): string {
  const home = report.scope.home;
  const visible = visibleSections(report);
  const agents = report.tools.filter(tool => tool.category === 'agent');
  const developers = report.tools.filter(tool => tool.category === 'developer-tool');
  const section = (title: string, tools: Tool[]): string[] => [
    `${title} (${tools.length})`,
    ...(tools.length ? tools.flatMap(tool => entry(tool, expanded, home, width)) : ['- None detected']),
    '',
  ];
  const view = viewLine(report);
  const lines = [
    'Agent Rolecall',
    `Scope: ${report.scope.home} + ${report.scope.cwd}`,
    ...(view ? [view] : []),
    '',
    ...(visible.agents ? section('Agents', agents) : []),
    ...(visible.developerTools ? section('Developer tools', developers) : []),
    ...visible.components.flatMap(kind => [...componentSection(report, kind, width), '']),
    `Findings: ${report.findings.length}`,
  ];
  if (expanded)
    lines.push(
      ...report.findings.map(
        finding =>
          `- ${finding.severity.toUpperCase()} ${finding.toolIds?.join(', ') || 'scan'}: ${finding.message}${finding.path ? ` (${tilde(finding.path, home)})` : ''}`,
      ),
    );
  lines.push('', `Summary: ${summaryLine(report)}`);
  return `${lines.join('\n')}\n`;
}
