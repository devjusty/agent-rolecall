import type { Basis, Report, Tool } from '../model.js';

export function basisText(basis: Basis[] = []): string {
  return basis.length === 1 ? `${basis[0]} only` : basis.join(', ');
}

// Status with, for footprint-only tools, what the footprint rests on, e.g. "footprint: config only".
export function statusLabel(tool: Tool): string {
  const text = basisText(tool.basis);
  return tool.status === 'footprint' && text ? `${tool.status}: ${text}` : tool.status;
}

// Display name for a tool id, falling back to the id for tools that are not in the report.
export function toolNamer(report: Report): (id: string) => string {
  const names = new Map(report.tools.map(tool => [tool.id, tool.name]));
  return id => names.get(id) ?? id;
}

export const tilde = (path: string, home: string): string =>
  home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path;

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

// "2026-12-18T21:28:45.949Z" -> "2026-12-18 21:28 UTC"; anything else is returned unchanged.
export function friendlyTime(iso: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso);
  return match ? `${match[1]} ${match[2]} UTC` : iso;
}

export function summaryLine(report: Report): string {
  const count = (category: Tool['category']) => report.tools.filter(tool => tool.category === category).length;
  const bySeverity = (['error', 'warning'] as const)
    .map(severity => [severity, report.findings.filter(f => f.severity === severity).length] as const)
    .filter(([, n]) => n)
    .map(([severity, n]) => plural(n, severity));
  const detail = bySeverity.length ? ` (${bySeverity.join(', ')})` : '';
  return `${plural(count('agent'), 'agent')}, ${plural(count('developer-tool'), 'developer tool')}, ${plural(report.findings.length, 'finding')}${detail}`;
}
