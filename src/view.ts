import { catalog } from './catalog.js';
import { compare } from './comparison.js';
import type { Component, Finding, Report, Tool } from './model.js';

// Focus flags narrow a finished report to part of the inventory, in every output format.
// Tool flags choose tools by category; component flags choose component kinds. The two kinds
// narrow each other, and flags of the same kind add up.
export type FocusFlag = 'agents' | 'developer-tools' | 'skills' | 'plugins' | 'hooks' | 'mcp' | 'lsp';

export const focusFlags: readonly FocusFlag[] = ['agents', 'developer-tools', 'skills', 'plugins', 'hooks', 'mcp', 'lsp'];

const categoryOf: Partial<Record<FocusFlag, Tool['category']>> = { agents: 'agent', 'developer-tools': 'developer-tool' };

export const componentKindOf: Partial<Record<FocusFlag, Component['kind']>> = {
  skills: 'skill',
  plugins: 'plugin',
  hooks: 'hook',
  mcp: 'mcp',
  lsp: 'lsp',
};

function selected<T>(view: ReadonlySet<FocusFlag>, map: Partial<Record<FocusFlag, T>>): Set<T> {
  return new Set([...view].flatMap(flag => (map[flag] === undefined ? [] : [map[flag] as T])));
}

// Trims a report to the view. Scan-wide findings (no toolIds) always stay; tool-level findings
// (no kinds) only show when no component flag is set. The input report is not mutated.
export function focusReport(report: Report, view: ReadonlySet<FocusFlag>): Report {
  if (!view.size) return report;
  const categories = selected(view, categoryOf);
  const kinds = selected(view, componentKindOf);
  const toolPasses = (tool: Pick<Tool, 'category' | 'alsoCategory'>) =>
    !categories.size || categories.has(tool.category) || (!!tool.alsoCategory && categories.has(tool.alsoCategory));
  const candidates = new Map(report.tools.filter(toolPasses).map(tool => [tool.id, tool]));
  const listed = new Set(report.tools.map(tool => tool.id));
  // A finding's tool may be absent from the report (e.g. its only config was unreadable). Its category
  // then comes from the catalog; when that is unknown too, the finding is kept rather than hidden.
  const toolIdPasses = (id: string) => {
    if (listed.has(id)) return candidates.has(id);
    const entry = catalog.find(item => item.id === id);
    return !entry || toolPasses(entry);
  };
  const findingPasses = (finding: Finding) => {
    if (!finding.toolIds) return true;
    if (!finding.toolIds.some(toolIdPasses)) return false;
    return !kinds.size || (finding.kinds ?? []).some(kind => kinds.has(kind));
  };
  const findings = report.findings.filter(findingPasses);
  const withFindings = new Set(findings.flatMap(finding => finding.toolIds ?? []));
  const tools = [...candidates.values()].flatMap(tool => {
    if (!kinds.size) return [tool];
    const components = tool.components.filter(component => kinds.has(component.kind));
    return components.length || withFindings.has(tool.id) ? [{ ...tool, components }] : [];
  });
  return { ...report, view: [...view].sort(), tools, findings, comparison: compare(tools, findings) };
}
