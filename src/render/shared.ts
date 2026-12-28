import type { Basis, Component, Finding, Report, Tool } from '../model.js';
import { componentKindOf, type FocusFlag, focusFlags } from '../view.js';

function basisText(basis: Basis[] = []): string {
  return basis.length === 1 ? `${basis[0]} only` : basis.join(', ');
}

// Installed and footprint state, including basis for configured footprints when known.
export function statusLabel(tool: Pick<Tool, 'installed' | 'footprint'> & { basis?: Basis[] }): string {
  const text = basisText(tool.basis);
  const installed = tool.installed ? 'installed' : 'not installed';
  const footprint = tool.footprint ? `footprint${text ? `: ${text}` : ''}` : 'no footprint';
  return `${installed}; ${footprint}`;
}

// Display name for a tool id, falling back to the id for tools that are not in the report.
export function toolNamer(report: Pick<Report, 'tools'>): (id: string) => string {
  const names = new Map(report.tools.map(tool => [tool.id, tool.name]));
  return id => names.get(id) ?? id;
}

export const tilde = (path: string, home: string): string =>
  home && (path === home || path.startsWith(`${home}/`) || path.startsWith(`${home}\\`)) ? `~${path.slice(home.length)}` : path;

// A component's name, marked when its own configuration turns it off.
export const offLabel = (component: Component, name = component.name): string => (component.disabled ? `${name} (off)` : name);

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

// "2026-12-18T21:28:45.949Z" -> "2026-12-18 21:28 UTC"; anything else is returned unchanged.
export function friendlyTime(iso: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso);
  return match ? `${match[1]} ${match[2]} UTC` : iso;
}

type Sections = { agents: boolean; developerTools: boolean; components: Component['kind'][] };

// Which report sections a renderer shows for the report's view. Component flags show only their
// component sections (in flag order); tool flags hide the other category; no view shows everything.
export function visibleSections(report: Report): Sections {
  const view = new Set(report.view ?? []);
  const components = focusFlags.flatMap(flag => {
    const kind = componentKindOf[flag];
    return view.has(flag) && kind ? [kind] : [];
  });
  if (components.length) return { agents: false, developerTools: false, components };
  const toolFlags: FocusFlag[] = ['agents', 'developer-tools'];
  const anyTool = toolFlags.some(flag => view.has(flag));
  return { agents: !anyTool || view.has('agents'), developerTools: !anyTool || view.has('developer-tools'), components: [] };
}

// The category a tool is listed and counted under: its main one, or its second one in a view of only that category.
export function shownCategory(tool: Tool, report: Report): Tool['category'] {
  if (!tool.alsoCategory) return tool.category;
  const flags = { agent: 'agents', 'developer-tool': 'developer-tools' } as const;
  const inView = (category: Tool['category']) => !!report.view?.includes(flags[category]);
  return inView(tool.alsoCategory) && !inView(tool.category) ? tool.alsoCategory : tool.category;
}

// ` (also a developer tool)` / ` (also an agent)` for a tool with a second category; empty for any other tool.
export function alsoNote(tool: Tool, report: Report): string {
  if (!tool.alsoCategory) return '';
  return shownCategory(tool, report) === 'agent' ? ' (also a developer tool)' : ' (also an agent)';
}

const severityOrder: Finding['severity'][] = ['error', 'warning', 'info'];

// The report's findings, most serious first; those of one severity keep their order, which is by tool.
export const orderedFindings = (report: Report): Finding[] =>
  severityOrder.flatMap(severity => report.findings.filter(finding => finding.severity === severity));

export const viewLine = (report: Report): string | undefined => (report.view?.length ? `View: ${report.view.join(', ')}` : undefined);

export function summaryLine(report: Report): string {
  // `generic` holds shared skill folders no tool claims; it is not an agent.
  const count = (category: Tool['category']) =>
    report.tools.filter(tool => shownCategory(tool, report) === category && tool.id !== 'generic').length;
  const bySeverity = (['error', 'warning'] as const)
    .map(severity => [severity, report.findings.filter(f => f.severity === severity).length] as const)
    .filter(([, n]) => n)
    .map(([severity, n]) => plural(n, severity));
  const detail = bySeverity.length ? ` (${bySeverity.join(', ')})` : '';
  return `${plural(count('agent'), 'agent')}, ${plural(count('developer-tool'), 'developer tool')}, ${plural(report.findings.length, 'finding')}${detail}`;
}
