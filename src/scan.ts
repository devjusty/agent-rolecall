import { audit, mergeFindings } from './audit.js';
import { catalog } from './catalog.js';
import { compare } from './comparison.js';
import { evidenceBasis, pathDirectories } from './fs.js';
import type { Adapter, AdapterFinding, Report, ScanContext, Tool } from './model.js';
import { sanitizeReport } from './redact.js';
import { suggestions } from './suggestions.js';

function copyTool(tool: Tool): Tool {
  return {
    ...tool,
    evidence: [...tool.evidence],
    components: [...tool.components],
    capabilities: [...tool.capabilities],
    installSources: [...tool.installSources],
  };
}

function trackVersion(versions: Map<string, Set<string>>, tool: Tool): Set<string> {
  const seen = versions.get(tool.id) ?? new Set<string>();
  if (tool.version) seen.add(tool.version);
  versions.set(tool.id, seen);
  return seen;
}

function merge(tools: Map<string, Tool>, versions: Map<string, Set<string>>, incoming: Tool): void {
  const seen = trackVersion(versions, incoming);
  const existing = tools.get(incoming.id);
  if (!existing) {
    tools.set(incoming.id, copyTool(incoming));
    return;
  }
  existing.installed ||= incoming.installed;
  existing.footprint ||= incoming.footprint;
  existing.evidence.push(...incoming.evidence);
  existing.components.push(...incoming.components);
  existing.capabilities = [...new Set([...existing.capabilities, ...incoming.capabilities])].sort();
  existing.installSources = [...new Set([...existing.installSources, ...incoming.installSources])].sort();
  existing.version = seen.size === 1 ? [...seen][0] : undefined;
}

export async function scan(context: ScanContext, adapters: Adapter[]): Promise<Report> {
  const tools = new Map<string, Tool>();
  const versions = new Map<string, Set<string>>();
  const findings: AdapterFinding[] = [];
  const covered: string[] = [];
  let completed = 0;
  for (const adapter of adapters) {
    try {
      const result = await adapter.scan(context);
      completed++;
      findings.push(...result.findings);
      covered.push(...(result.covered ?? []));
      for (const incoming of result.tools) merge(tools, versions, incoming);
    } catch {
      findings.push({
        code: 'adapter-error',
        severity: 'error',
        message: `Detector ${adapter.id} could not complete`,
      });
    }
  }
  if (adapters.length && completed === 0)
    findings.push({
      code: 'scan-incomplete',
      severity: 'error',
      message: 'All detectors failed; inventory is incomplete',
    });
  const ordered = [...tools.values()].sort((a, b) => a.id.localeCompare(b.id));
  for (const tool of ordered) {
    tool.basis = evidenceBasis(tool.evidence);
    const alsoCategory = catalog.find(entry => entry.id === tool.id)?.alsoCategory;
    if (alsoCategory) tool.alsoCategory = alsoCategory;
  }
  const audited = mergeFindings(
    audit(ordered, findings, { covered, versions, pathDirs: pathDirectories(context, context.platform === 'win32') }),
  ).map(finding => ({ ...finding, suggestion: suggestions[finding.code] }));
  return sanitizeReport({
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    scope: { home: context.home, cwd: context.cwd, platform: context.platform },
    tools: ordered,
    findings: audited,
    comparison: compare(ordered, audited),
  });
}
