import { classify, type PackageSource } from '../catalog.js';
import type { Adapter, Evidence, Finding, ScanContext, Tool } from '../model.js';

const managerBinary = { homebrew: 'brew', npm: 'npm', pnpm: 'pnpm', dpkg: 'dpkg-query', rpm: 'rpm' } as const;

const failureReason: Record<string, string> = { timeout: ' (timed out)', 'too-large': ' (output too large)' };

export async function packages(
  context: ScanContext,
  manager: 'homebrew' | 'npm' | 'pnpm' | 'dpkg' | 'rpm',
  entries: (value: unknown) => { source: PackageSource; name: string; version?: string }[],
  parse: (stdout: string) => unknown = JSON.parse,
): Promise<ReturnType<Adapter['scan']> extends Promise<infer T> ? T : never> {
  const result = await context.probe.run(manager);
  if (result.error) {
    // Manager absent from PATH entirely: nothing to report. Present but outside the trusted dirs: say so.
    if (result.error === 'not-found' && !(await context.fs.findOnPath(managerBinary[manager], context)).length) {
      return { tools: [], findings: [] };
    }
    const message =
      result.error === 'not-found'
        ? manager === 'npm' || manager === 'pnpm'
          ? `${manager} not probed (not in trusted dirs; nvm/fnm/pnpm roots are scanned from disk)`
          : `${manager} not probed (not in trusted dirs)`
        : `${manager} inventory unavailable${failureReason[result.error] || ''}`;
    return { tools: [], findings: [{ code: 'package-source-unavailable', severity: 'info', message }] };
  }
  let parsed: unknown;
  try {
    parsed = parse(result.stdout);
  } catch {
    return {
      tools: [],
      findings: [{ code: 'malformed-package-metadata', severity: 'warning', message: `${manager} returned invalid metadata` }],
    };
  }
  const tools: Tool[] = [];
  const findings: Finding[] = [];
  try {
    for (const item of entries(parsed).slice(0, 10000)) {
      if (
        !item ||
        typeof item.name !== 'string' ||
        !/^[\w@./+-]{1,256}$/.test(item.name) ||
        (item.version !== undefined && (typeof item.version !== 'string' || item.version.length > 128))
      ) {
        findings.push({ code: 'malformed-package-metadata', severity: 'warning', message: `${manager} returned an invalid package entry` });
        continue;
      }
      const product = classify(item.source, item.name);
      if (!product) continue;
      const evidence: Evidence = {
        path: `${manager}:${item.name}`,
        detector: manager,
        confidence: 'confirmed',
        scope: 'system',
        kind: 'package',
      };
      tools.push({
        id: product.id,
        name: product.name,
        category: product.category,
        installed: true,
        footprint: false,
        evidence: [evidence],
        components: [],
        capabilities: [],
        version: item.version,
        installSources: [manager],
      });
    }
  } catch {
    findings.push({ code: 'malformed-package-metadata', severity: 'warning', message: `${manager} returned unsupported metadata` });
  }
  return { tools, findings };
}
