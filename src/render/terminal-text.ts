import type { Component, Tool } from '../model.js';
import { offLabel } from './shared.js';

// Terminal styling: ANSI colour and status marks only when `color` is set (an interactive terminal), else plain text.
export type Paint = {
  dim: (text: string) => string;
  bold: (text: string) => string;
  severity: (severity: string) => string;
  mark: (installed: boolean) => string;
};

const ansi = (code: string) => (text: string) => `\x1b[${code}m${text}\x1b[0m`;
const severityColor: Record<string, (text: string) => string> = { error: ansi('31'), warning: ansi('33'), info: ansi('36') };

export function paint(color: boolean): Paint {
  if (!color) return { dim: text => text, bold: text => text, severity: text => text, mark: () => '-' };
  const dim = ansi('2');
  return {
    dim,
    bold: ansi('1'),
    severity: text => (severityColor[text.trim()] ?? (value => value))(text),
    mark: installed => (installed ? ansi('32')('✓') : dim('○')),
  };
}

// `<indent><label>: a, b, c`, wrapped on item boundaries with a hanging indent when `width` is set.
export function list(indent: string, label: string, items: string[], width?: number): string[] {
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

// Items joined with ", " and broken into lines of at most `width` columns (counting `indent`); one line without `width`.
export function wrapItems(items: string[], indent: number, width?: number): string[] {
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

export type DetailRow = { head?: string; items: string[] };

// Name-only components (MCP, LSP) as one row per scope and profile.
export function scopedRows(tool: Tool, kind: Component['kind']): DetailRow[] {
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
