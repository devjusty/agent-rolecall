import { nodeLabel } from '../audit.js';
import type { Component, Finding, NodeOrigin, Report, Tool } from '../model.js';
import { alsoNote, offLabel, orderedFindings, shownCategory, summaryLine, tilde, toolNamer, viewLine, visibleSections } from './shared.js';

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

// Terminal styling: ANSI colour and status marks only when `color` is set (an interactive terminal), else plain text.
type Paint = {
  dim: (text: string) => string;
  bold: (text: string) => string;
  severity: (severity: string) => string;
  mark: (installed: boolean) => string;
};

const ansi = (code: string) => (text: string) => `\x1b[${code}m${text}\x1b[0m`;
const severityColor: Record<string, (text: string) => string> = { error: ansi('31'), warning: ansi('33'), info: ansi('36') };

function paint(color: boolean): Paint {
  if (!color) return { dim: text => text, bold: text => text, severity: text => text, mark: () => '-' };
  const dim = ansi('2');
  return {
    dim,
    bold: ansi('1'),
    severity: text => (severityColor[text.trim()] ?? (value => value))(text),
    mark: installed => (installed ? ansi('32')('✓') : dim('○')),
  };
}

// Where an installed tool comes from: its package sources, else its launcher; `config only` when not installed.
function source(tool: Tool, home: string, expanded: boolean): string {
  if (tool.installSources.length) return tool.installSources.map(item => (expanded && item === 'npm' ? npmSource(tool) : item)).join(', ');
  const executables = [...new Set(tool.evidence.filter(item => item.kind === 'executable').map(item => item.path))];
  if (executables.length) return `${tilde(executables[0], home)}${executables.length > 1 ? ` (+${executables.length - 1} more)` : ''}`;
  return tool.installed ? 'installed' : 'config only';
}

const DETAIL_INDENT = 6;
const LABEL_WIDTH = 10;
const NAME_CAP = 28;

// Items joined with ", " and broken into lines of at most `width` columns (counting `indent`); one line without `width`.
function wrapItems(items: string[], indent: number, width?: number): string[] {
  if (!width) return [items.join(', ')];
  const lines: string[] = [];
  let current = '';
  items.forEach((item, i) => {
    const piece = item + (i < items.length - 1 ? ',' : '');
    if (current && indent + current.length + 1 + piece.length > width) {
      lines.push(current);
      current = piece;
    } else current = current ? `${current} ${piece}` : piece;
  });
  return [...lines, current];
}

type DetailRow = { head?: string; items: string[] };

// `      Label    head: a, b, c` rows under a tool, the label shown once and every row aligned after it.
function detail(label: string, rows: DetailRow[], p: Paint, width?: number): string[] {
  const pad = ' '.repeat(DETAIL_INDENT + LABEL_WIDTH);
  return rows.flatMap((row, index) => {
    const head = row.head ? `${row.head}: ` : '';
    const lead = index === 0 ? ' '.repeat(DETAIL_INDENT) + p.dim(label.padEnd(LABEL_WIDTH)) : pad;
    const [first, ...rest] = wrapItems(row.items, pad.length + head.length, width);
    return [`${lead}${head}${first}`, ...rest.map(line => `${pad}${' '.repeat(head.length)}${line}`)];
  });
}

// Name-only components (MCP, LSP) as one row per scope and profile.
function scopedRows(tool: Tool, kind: Component['kind']): DetailRow[] {
  const groups = new Map<string, { scope: string; profile?: string; names: Set<string> }>();
  for (const component of tool.components) {
    if (component.kind !== kind) continue;
    const key = `${component.source.scope}\0${component.profile ?? ''}`;
    const group = groups.get(key) ?? { scope: component.source.scope, profile: component.profile, names: new Set<string>() };
    group.names.add(offLabel(component));
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort(
      (a, b) =>
        ['user', 'project', 'system'].indexOf(a.scope) - ['user', 'project', 'system'].indexOf(b.scope) ||
        (a.profile ?? '').localeCompare(b.profile ?? ''),
    )
    .map(group => ({ head: `${group.scope}${group.profile ? ` (${group.profile})` : ''}`, items: [...group.names].sort() }));
}

// Plugin names; outside --audit the `@marketplace` or `@version` suffix is dropped (`fallow@fallow-skills` -> `fallow`).
function pluginNames(tool: Tool, expanded: boolean): string[] {
  const names = tool.components
    .filter(c => c.kind === 'plugin')
    .map(c => offLabel(c, expanded ? c.name : c.name.replace(/(?<=.)@[^@/]+$/, '')));
  return [...new Set(names)].sort();
}

function toolDetails(tool: Tool, expanded: boolean, p: Paint, width?: number): string[] {
  const lines: string[] = [];
  if (expanded && tool.basis?.length) lines.push(...detail('Evidence', [{ items: tool.basis }], p, width));
  if (expanded) {
    const counts = (['skill', 'hook'] as const)
      .map(kind => [kind, tool.components.filter(c => c.kind === kind).length] as const)
      .filter(([, n]) => n)
      .map(([kind, n]) => `${n} ${kind}${n === 1 ? '' : 's'}`);
    if (counts.length) lines.push(...detail('Counts', [{ items: counts }], p, width));
  }
  const plugins = pluginNames(tool, expanded);
  if (plugins.length) lines.push(...detail('Plugins', [{ items: plugins }], p, width));
  for (const [kind, label] of [
    ['mcp', 'MCP'],
    ['lsp', 'LSP'],
  ] as const) {
    const rows = scopedRows(tool, kind);
    if (rows.length) lines.push(...detail(label, rows, p, width));
  }
  return lines;
}

// Installed tools first, then config-only ones, each by name.
const byStatusThenName = (a: Tool, b: Tool): number =>
  Number(b.installed) - Number(a.installed) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

// `counted`: whether the header counts installed and config-only tools (not for the one unattributed entry).
function toolSection(title: string, tools: Tool[], options: EntryOptions, counted = true): string[] {
  const { p } = options;
  if (!tools.length) return [`${p.bold(title)}: none detected`, ''];
  const installed = tools.filter(tool => tool.installed).length;
  const counts = [installed ? `${installed} installed` : '', tools.length - installed ? `${tools.length - installed} config only` : '']
    .filter(Boolean)
    .join(', ');
  const nameWidth = Math.min(NAME_CAP, Math.max(...tools.map(tool => tool.name.length)));
  return [
    counted ? `${p.bold(title)}: ${counts}` : p.bold(title),
    ...[...tools].sort(byStatusThenName).flatMap(tool => {
      const from = source(tool, options.home, options.expanded) + options.note(tool);
      const shown = tool.installed ? from : p.dim(from);
      // A name longer than the column puts its source on the next line, still in the column.
      const head =
        tool.name.length > nameWidth
          ? [`  ${p.mark(tool.installed)} ${tool.name}`, `${' '.repeat(4 + nameWidth + 2)}${shown}`]
          : [`  ${p.mark(tool.installed)} ${tool.name.padEnd(nameWidth)}  ${shown}`];
      return [...head, ...toolDetails(tool, options.expanded, p, options.width)];
    }),
    '',
  ];
}

type EntryOptions = { expanded: boolean; home: string; width?: number; p: Paint; note: (tool: Tool) => string };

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
function componentSection(report: Report, kind: Component['kind'], width?: number): string[] {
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

function findingLines(report: Report, p: Paint): string[] {
  const nameOf = toolNamer(report);
  const home = report.scope.home;
  // Findings that differ only in their path are one entry.
  const entries = new Map<string, { finding: Finding; count: number; paths: string[] }>();
  for (const finding of orderedFindings(report)) {
    const key = [finding.severity, finding.code, finding.message, ...(finding.toolIds ?? [])].join('\0');
    const entry = entries.get(key) ?? { finding, count: 0, paths: [] };
    entry.count++;
    if (finding.path) entry.paths.push(tilde(finding.path, home));
    entries.set(key, entry);
  }
  const indent = ' '.repeat(13);
  return [...entries.values()].flatMap(({ finding, count, paths }) => {
    const who = finding.toolIds?.map(nameOf).join(', ') || 'scan';
    const many = count > 1;
    const where = many ? ` (${count})` : paths.map(path => ` (${path})`).join('');
    return [
      `  ${p.severity(finding.severity.padEnd(7))}  ${who}: ${finding.message}${where && p.dim(where)}`,
      ...(many ? paths.map(path => p.dim(indent + path)) : []),
      ...(finding.suggestion ? [`${indent}Fix: ${finding.suggestion}`] : []),
    ];
  });
}

// `width` (terminal columns) enables wrapping of long lists; omit it for unwrapped output (pipes, files).
// `color` adds ANSI colour and status marks, for an interactive terminal only.
// `report.view` (set by focus flags) decides which sections are shown.
export function renderTerminal(report: Report, expanded = false, width?: number, color = false): string {
  const home = report.scope.home;
  const p = paint(color);
  const options: EntryOptions = { expanded, home, width, p, note: tool => alsoNote(tool, report) };
  const visible = visibleSections(report);
  const unattributed = report.tools.filter(tool => tool.id === 'generic');
  const agents = report.tools.filter(tool => shownCategory(tool, report) === 'agent' && tool.id !== 'generic');
  const developers = report.tools.filter(tool => shownCategory(tool, report) === 'developer-tool');
  const view = viewLine(report);
  const cwd = tilde(report.scope.cwd, home);
  const lines = [
    `${p.bold('Agent Rolecall')}: ${cwd === '~' ? '~' : `~ + ${cwd}`}`,
    ...(view ? [view] : []),
    '',
    ...(visible.agents ? toolSection('Agents', agents, options) : []),
    ...(visible.developerTools ? toolSection('Developer tools', developers, options) : []),
    ...(visible.agents && unattributed.length ? toolSection('Unattributed', unattributed, options, false) : []),
    ...visible.components.flatMap(kind => [...componentSection(report, kind, width), '']),
  ];
  if (expanded && report.findings.length) lines.push(`${p.bold('Findings')}: ${report.findings.length}`, ...findingLines(report, p), '');
  const hint = !expanded && report.findings.length ? ' Run with --audit to see the findings.' : '';
  lines.push(`Summary: ${summaryLine(report)}.${hint}`);
  return `${lines.join('\n')}\n`;
}
