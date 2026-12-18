import type { Adapter, Report, ScanContext, Tool, Finding } from './model.js';
import { audit, compare } from './audit.js';
import { sanitizeReport } from './redact.js';

export async function scan(context: ScanContext, adapters: Adapter[]): Promise<Report> {
  const tools = new Map<string, Tool>();
  const findings: Finding[] = [];
  for (const adapter of adapters) {
    try {
      const result = await adapter.scan(context);
      findings.push(...result.findings);
      for (const incoming of result.tools) {
        const existing = tools.get(incoming.id);
        if (!existing) {
          tools.set(incoming.id, { ...incoming, evidence: [...incoming.evidence], components: [...incoming.components], capabilities: [...incoming.capabilities], installSources: [...incoming.installSources] });
          continue;
        }
        existing.status = existing.status === 'installed' || incoming.status === 'installed' ? 'installed' : 'footprint';
        existing.evidence.push(...incoming.evidence);
        existing.components.push(...incoming.components);
        existing.capabilities = [...new Set([...existing.capabilities, ...incoming.capabilities])].sort();
        existing.installSources = [...new Set([...existing.installSources, ...incoming.installSources])].sort();
        if (existing.version && incoming.version && existing.version !== incoming.version) existing.version = undefined;
        else existing.version ||= incoming.version;
      }
    } catch {
      findings.push({ code: 'adapter-error', severity: 'error', message: `Detector ${adapter.id} could not complete` });
    }
  }
  const ordered = [...tools.values()].sort((a, b) => a.id.localeCompare(b.id));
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
