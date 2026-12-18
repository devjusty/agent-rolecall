import type { Report, Tool } from '../model.js';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function toolRows(tools: Tool[]): string {
  return tools
    .map(
      tool =>
        `<tr><td>${escapeHtml(tool.name)}</td><td>${tool.status}</td><td>${escapeHtml(tool.installSources.join(', ') || '—')}</td></tr>`,
    )
    .join('');
}
function table(headers: string[], body: string): string {
  return `<table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
}

export function renderHtml(report: Report): string {
  const components = report.tools
    .flatMap(tool =>
      tool.components.map(
        component =>
          `<tr><td>${escapeHtml(tool.name)}</td><td>${component.kind}</td><td>${escapeHtml(component.name)}</td><td>${escapeHtml(component.referencedPath || component.source.path)}</td></tr>`,
      ),
    )
    .join('');
  const comparison = report.comparison.tools
    .map(
      item =>
        `<tr><td>${escapeHtml(item.id)}</td><td>${item.status}</td><td>${escapeHtml(item.capabilities.join(', '))}</td><td>${item.findings.info}</td><td>${item.findings.warning}</td><td>${item.findings.error}</td></tr>`,
    )
    .join('');
  const findings = report.findings
    .map(
      item =>
        `<tr><td>${item.severity}</td><td>${escapeHtml(item.toolId || 'scan')}</td><td>${escapeHtml(item.message)}</td><td>${escapeHtml(item.path || '—')}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Agent Inventory</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:1100px;margin:2rem auto;padding:0 1rem;color:#17212b;background:#fafbfc}h1{margin-bottom:0}section{margin:2rem 0;overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.6rem;border-bottom:1px solid #d8dfe6;vertical-align:top;overflow-wrap:anywhere}th{background:#edf2f7}small{color:#55616d}</style></head><body><h1>Agent Inventory</h1><small>Generated ${escapeHtml(report.generatedAt)} · ${escapeHtml(report.scope.home)} + ${escapeHtml(report.scope.cwd)}</small><section><h2>Agents</h2>${table(['Tool', 'Status', 'Install sources'], toolRows(report.tools.filter(t => t.category === 'agent')))}</section><section><h2>Developer tools</h2>${table(['Tool', 'Status', 'Install sources'], toolRows(report.tools.filter(t => t.category === 'developer-tool')))}</section><section><h2>Components</h2>${table(['Tool', 'Kind', 'Name', 'Path'], components)}</section><section><h2>Comparison</h2>${table(['Tool', 'Presence', 'Capabilities', 'Info', 'Warning', 'Error'], comparison)}</section><section><h2>Findings</h2>${table(['Severity', 'Tool', 'Finding', 'Path'], findings)}</section></body></html>\n`;
}
