import type { Report, Tool } from '../model.js';
import {
  alsoNote,
  friendlyTime,
  offLabel,
  orderedFindings,
  shownCategory,
  statusLabel,
  summaryLine,
  tilde,
  toolNamer,
  viewLine,
  visibleSections,
} from './shared.js';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function toolRows(tools: Tool[], report: Report): string {
  return tools
    .map(
      tool =>
        `<tr><td>${escapeHtml(tool.name)}</td><td class="s-${tool.installed ? 'installed' : 'not-installed'}">${escapeHtml(statusLabel(tool) + alsoNote(tool, report))}</td><td>${escapeHtml(tool.installSources.join(', ') || '—')}</td></tr>`,
    )
    .join('');
}
function table(headers: string[], body: string): string {
  return `<table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
}

export function renderHtml(report: Report): string {
  const nameOf = toolNamer(report);
  const home = (path: string): string => escapeHtml(tilde(path, report.scope.home));
  const agents = report.tools.filter(tool => shownCategory(tool, report) === 'agent');
  const developers = report.tools.filter(tool => shownCategory(tool, report) === 'developer-tool');
  const componentCount = report.tools.reduce((n, tool) => n + tool.components.length, 0);
  const components = report.tools
    .filter(tool => tool.components.length)
    .map(tool => {
      const rows = tool.components
        .map(
          c =>
            `<tr><td>${c.source.scope}</td><td>${c.kind}</td><td>${escapeHtml(offLabel(c))}</td><td>${home(c.referencedPath || c.source.path)}</td></tr>`,
        )
        .join('');
      return `<details><summary>${escapeHtml(tool.name)} (${tool.components.length})</summary>${table(['Scope', 'Kind', 'Name', 'Path'], rows)}</details>`;
    })
    .join('');
  const comparison = report.comparison.tools
    .map(
      item =>
        `<tr><td>${escapeHtml(nameOf(item.id))}</td><td class="s-${item.installed ? 'installed' : 'not-installed'}">${escapeHtml(statusLabel(item))}</td><td>${escapeHtml(item.capabilities.join(', '))}</td><td>${item.findings.info}</td><td>${item.findings.warning}</td><td>${item.findings.error}</td></tr>`,
    )
    .join('');
  const findings = orderedFindings(report)
    .map(
      item =>
        `<tr><td class="v-${item.severity}">${item.severity}</td><td>${escapeHtml(item.toolIds ? item.toolIds.map(nameOf).join(', ') : 'scan')}</td><td>${escapeHtml(item.message)}</td><td>${item.path ? home(item.path) : '—'}</td><td>${escapeHtml(item.suggestion ?? '—')}</td></tr>`,
    )
    .join('');
  const visible = visibleSections(report);
  const view = viewLine(report);
  const toolSection = (title: string, tools: Tool[]): string =>
    `<section><h2>${title} (${tools.length})</h2>${table(['Tool', 'Status', 'Install sources'], toolRows(tools, report))}</section>`;
  // Component views show only the Components and Findings tables.
  const comparisonSection = visible.components.length
    ? ''
    : `<section><h2>Comparison (${report.comparison.tools.length})</h2>${table(['Tool', 'Presence', 'Capabilities', 'Info', 'Warning', 'Error'], comparison)}</section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Agent Rolecall</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:1100px;margin:2rem auto;padding:0 1rem;color:#17212b;background:#fafbfc}h1{margin-bottom:0}section{margin:2rem 0;overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.6rem;border-bottom:1px solid #d8dfe6;vertical-align:top;overflow-wrap:anywhere}th{background:#edf2f7}small{color:#55616d}.s-installed{color:#166534;font-weight:600}.s-footprint{color:#92400e}.v-error{color:#b91c1c;font-weight:600}.v-warning{color:#92400e;font-weight:600}.v-info{color:#55616d}details{margin:.5rem 0}summary{cursor:pointer;font-weight:600;padding:.4rem 0}th{position:sticky;top:0}</style></head><body><h1>Agent Rolecall</h1><small>Generated ${escapeHtml(friendlyTime(report.generatedAt))} · ${escapeHtml(report.scope.home)} + ${escapeHtml(report.scope.cwd)}</small>${view ? `<p>${escapeHtml(view)}</p>` : ''}<p>${escapeHtml(summaryLine(report))}</p>${visible.agents ? toolSection('Agents', agents) : ''}${visible.developerTools ? toolSection('Developer tools', developers) : ''}<section><h2>Components (${componentCount})</h2>${components}</section>${comparisonSection}<section><h2>Findings (${report.findings.length})</h2>${table(['Severity', 'Tool', 'Finding', 'Path', 'Fix'], findings)}</section></body></html>\n`;
}
