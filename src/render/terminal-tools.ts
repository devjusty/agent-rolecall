import type { NodeOrigin, Tool } from '../model.js';
import { hasLauncher, nodeLabel, offPathPackages } from '../node-label.js';
import { offLabel, tilde } from './shared.js';
import { type DetailRow, type Paint, scopedRows, wrapItems } from './terminal-text.js';

const nodeOrder = ['system', 'nvm', 'fnm', 'mise', 'asdf', 'nodenv', 'nvm-windows', 'vite-plus', 'volta'];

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

// Where an installed tool comes from: its package sources, else its launcher; `config only` when not installed.
function source(tool: Tool, home: string, expanded: boolean): string {
  // An npm copy that is not on PATH is not where a launcher found elsewhere comes from.
  const extra = hasLauncher(tool) && offPathPackages(tool).length > 0;
  const sources = tool.installSources.filter(item => !(extra && item === 'npm'));
  if (sources.length) return sources.map(item => (expanded && item === 'npm' ? npmSource(tool) : item)).join(', ');
  const executables = [...new Set(tool.evidence.filter(item => item.kind === 'executable').map(item => item.path))];
  if (executables.length) return `${tilde(executables[0], home)}${executables.length > 1 ? ` (+${executables.length - 1} more)` : ''}`;
  return tool.installed ? 'installed' : 'config only';
}

const DETAIL_INDENT = 6;
const LABEL_WIDTH = 10;
const NAME_CAP = 28;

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
export function toolSection(title: string, tools: Tool[], options: EntryOptions, counted = true): string[] {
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

export type EntryOptions = { expanded: boolean; home: string; width?: number; p: Paint; note: (tool: Tool) => string };
