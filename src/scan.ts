import type { Adapter, Report, ScanContext, Tool, Finding } from './model.js';
import { audit, compare } from './audit.js';
import { evidenceBasis } from './fs.js';
import { sanitizeReport } from './redact.js';

function merge(tools: Map<string, Tool>, versions: Map<string, Set<string>>, incoming: Tool): void {
  if (incoming.version) {
    if (!versions.has(incoming.id)) versions.set(incoming.id, new Set());
    versions.get(incoming.id)!.add(incoming.version);
  }
  const existing = tools.get(incoming.id);
  if (!existing) {
    tools.set(incoming.id, { ...incoming, evidence: [...incoming.evidence], components: [...incoming.components], capabilities: [...incoming.capabilities], installSources: [...incoming.installSources] });
    return;
  }
  existing.status = existing.status === 'installed' || incoming.status === 'installed' ? 'installed' : 'footprint';
  existing.evidence.push(...incoming.evidence);
  existing.components.push(...incoming.components);
  existing.capabilities = [...new Set([...existing.capabilities, ...incoming.capabilities])].sort();
  existing.installSources = [...new Set([...existing.installSources, ...incoming.installSources])].sort();
  existing.version = versions.get(incoming.id)?.size === 1 ? [...versions.get(incoming.id)!][0] : undefined;
}

export async function scan(context: ScanContext, adapters: Adapter[]): Promise<Report> {
  const tools = new Map<string, Tool>();
  const versions = new Map<string, Set<string>>();
  const findings: Finding[] = [];
  let completed = 0;
  for (const adapter of adapters) {
    try {
      const result = await adapter.scan(context);
      completed++;
      findings.push(...result.findings);
      for (const incoming of result.tools) merge(tools, versions, incoming);
    } catch {
      findings.push({ code: 'adapter-error', severity: 'error', message: `Detector ${adapter.id} could not complete` });
    }
  }
  if (adapters.length && completed === 0) findings.push({
    code: 'scan-incomplete', severity: 'error', message: 'All detectors failed; inventory is incomplete',
  });
  const ordered = [...tools.values()].sort((a, b) => a.id.localeCompare(b.id));
  for (const tool of ordered) tool.basis = evidenceBasis(tool.evidence);
  const audited = audit(ordered, findings);
  return sanitizeReport({
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    scope: { home: context.home, cwd: context.cwd, platform: context.platform },
    tools: ordered,
    findings: audited,
    comparison: compare(ordered, audited),
  });
}
