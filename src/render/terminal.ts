import type { Finding, Report } from '../model.js';
import { alsoNote, orderedFindings, shownCategory, summaryLine, tilde, toolNamer, viewLine, visibleSections } from './shared.js';
import { componentSection } from './terminal-components.js';
import { nodeSection } from './terminal-node.js';
import { type Paint, paint } from './terminal-text.js';
import { type EntryOptions, toolSection } from './terminal-tools.js';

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
  // A focused view leaves tools out, so an install's list of tools would be wrong there.
  if (expanded && !report.view) lines.push(...nodeSection(report, p, width));
  if (expanded && report.findings.length) lines.push(`${p.bold('Findings')}: ${report.findings.length}`, ...findingLines(report, p), '');
  const hint = !expanded && report.findings.length ? ' Run with --audit to see the findings.' : '';
  lines.push(`Summary: ${summaryLine(report)}.${hint}`);
  return `${lines.join('\n')}\n`;
}
