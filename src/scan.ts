import { audit, mergeFindings } from './audit.js';
import { catalog } from './catalog.js';
import { compare } from './comparison.js';
import { evidenceBasis, pathDirectories } from './fs.js';
import { linkTargets } from './link-targets.js';
import type { Adapter, AdapterFinding, NodeInstall, Report, ScanContext, Tool } from './model.js';
import { leftoverFindings, nodeReport } from './node-current.js';
import { hasLauncher, isOffPath, offPathPackages } from './node-label.js';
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

// The version of a tool whose launcher was found, when its npm packages are all copies that are not on PATH: the one its
// other sources agree on, if any.
function launcherVersion(tool: Tool, found: Tool[]): string | undefined {
  const others = found.filter(item => item.id === tool.id && !item.evidence.some(source => isOffPath(source.node)));
  const versions = new Set(others.flatMap(item => item.version ?? []));
  return versions.size === 1 ? [...versions][0] : undefined;
}

// The Node.js install folder an npm package sits in: `<install>/lib/node_modules/<name>`, or on Windows
// `<install>\node_modules\<name>`.
const installFolder = (packagePath: string): string | undefined => /^(.*?)[\\/](?:lib[\\/])?node_modules[\\/]/.exec(packagePath)?.[1];

// A launcher on PATH that is a link into an off-PATH Node.js install belongs to that install, not to another copy of
// the tool. Link targets are read as text, never opened.
async function claimLaunchers(context: ScanContext, tool: Tool): Promise<void> {
  const packages = offPathPackages(tool);
  if (!packages.length) return;
  const launchers = tool.evidence.filter(item => item.kind === 'executable');
  const windows = context.platform === 'win32';
  const key = (path: string) => (windows ? path.replaceAll('\\', '/').toLowerCase() : path);
  const targets = (await Promise.all(launchers.map(launcher => linkTargets(context, launcher.path)))).flat().map(key);
  for (const item of packages) {
    const install = installFolder(item.path);
    if (install && targets.some(target => target.startsWith(`${key(install)}/`))) item.node = { ...item.node, linked: true };
  }
}

// What is known about a tool only once every detector has run.
function finish(tool: Tool, found: Tool[]): void {
  tool.basis = evidenceBasis(tool.evidence);
  if (hasLauncher(tool) && offPathPackages(tool).length) tool.version = launcherVersion(tool, found);
  const alsoCategory = catalog.find(entry => entry.id === tool.id)?.alsoCategory;
  if (alsoCategory) tool.alsoCategory = alsoCategory;
}

export async function scan(context: ScanContext, adapters: Adapter[]): Promise<Report> {
  const tools = new Map<string, Tool>();
  const versions = new Map<string, Set<string>>();
  const findings: AdapterFinding[] = [];
  const covered: string[] = [];
  const found: Tool[] = [];
  const nodes: NodeInstall[] = [];
  let completed = 0;
  for (const adapter of adapters) {
    try {
      const result = await adapter.scan(context);
      completed++;
      findings.push(...result.findings);
      covered.push(...(result.covered ?? []));
      nodes.push(...(result.nodes ?? []));
      found.push(...result.tools);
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
  for (const tool of ordered) await claimLaunchers(context, tool);
  for (const tool of ordered) finish(tool, found);
  const node = await nodeReport(context, nodes);
  findings.push(...leftoverFindings(node));
  const pathDirs = pathDirectories(context, context.platform === 'win32');
  const audited = mergeFindings(audit(ordered, findings, { covered, versions, pathDirs, nodeVersion: node?.current?.version })).map(
    finding => ({ ...finding, suggestion: suggestions[finding.code] }),
  );
  return sanitizeReport({
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    scope: { home: context.home, cwd: context.cwd, platform: context.platform },
    tools: ordered,
    findings: audited,
    comparison: compare(ordered, audited),
    ...(node && { node }),
  });
}
