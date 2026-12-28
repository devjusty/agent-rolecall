import type { NodeInstall, Report } from '../model.js';
import { isCurrent } from '../node-current.js';
import { nodeLabel } from '../node-label.js';
import { tilde, toolNamer } from './shared.js';
import { list, type Paint } from './terminal-text.js';

function origin({ manager }: NodeInstall): string {
  return manager === 'system' ? 'not from a known version manager' : `from ${manager}`;
}

// One install, padded to `column`, and the known tools npm put in it.
function installLines(install: NodeInstall, column: number, { node, scope, tools }: Report, p: Paint, width?: number): string[] {
  const nameOf = toolNamer({ tools });
  const marks = [
    isCurrent(install, node?.current) ? 'runs this scan' : '',
    install.active ? 'on PATH' : '',
    install.managerFound === false ? `${install.manager} not found` : '',
  ].filter(Boolean);
  const found = (install.tools ?? []).map(tool => (tool.version ? `${nameOf(tool.id)} ${tool.version}` : nameOf(tool.id)));
  const suffix = marks.length ? ` (${marks.join(', ')})` : '';
  return [
    `  - ${nodeLabel(install).padEnd(column)}  ${p.dim(tilde(install.path, scope.home))}${suffix}`,
    ...(found.length ? list('      ', 'npm tools', found, width) : []),
  ];
}

// The Node.js that ran the scan, then every install a version manager keeps.
export function nodeSection(report: Report, p: Paint, width?: number): string[] {
  if (!report.node) return [];
  const { current, installs } = report.node;
  const path = current ? p.dim(` (${tilde(current.path, report.scope.home)})`) : '';
  const running = current ? `: ${current.version} runs this scan, ${origin(current)}${path}` : '';
  const column = Math.max(0, ...installs.map(install => nodeLabel(install).length));
  return [`${p.bold('Node.js')}${running}`, ...installs.flatMap(install => installLines(install, column, report, p, width)), ''];
}
