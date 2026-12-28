import type { Component, Report, Tool } from '../model.js';
import { offLabel, toolNamer } from './shared.js';
import { list, scopedRows } from './terminal-text.js';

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
  const label = offLabel(c, skillLabel(c));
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

// `[<label> ]<scope>[ (profile)]: names` per scope and profile, for focused component sections.
function scopedLines(tool: Tool, kind: Component['kind'], width?: number): string[] {
  return scopedRows(tool, kind).flatMap(row => list('  ', row.head ?? '', row.items, width));
}

// One focused component section: each tool with that kind, then its names grouped by scope (and profile).
export function componentSection(report: Report, kind: Component['kind'], width?: number): string[] {
  const extra = findingOnlyLines(report, kind);
  if (kind === 'skill') {
    const [title, ...lines] = skillSection(report, width);
    if (!extra.length) return [title, ...lines];
    return [title, ...(lines[0] === '- None detected' ? [] : lines), ...extra];
  }
  const lines = report.tools.flatMap(tool => {
    const scoped = scopedLines(tool, kind, width);
    return scoped.length ? [`- ${tool.name}`, ...scoped] : [];
  });
  lines.push(...extra);
  return [componentTitles[kind], ...(lines.length ? lines : ['- None detected'])];
}
