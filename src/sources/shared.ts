import { classify, type PackageSource } from '../catalog.js';
import type { Adapter, Evidence, Finding, ScanContext, Tool } from '../model.js';

type Manager = 'homebrew' | 'npm' | 'pnpm' | 'dpkg' | 'rpm';
type PackageEntry = { source: PackageSource; name: string; version?: string };

const managerBinary = { homebrew: 'brew', npm: 'npm', pnpm: 'pnpm', dpkg: 'dpkg-query', rpm: 'rpm' } as const;
// npm/pnpm globals under nvm, fnm and pnpm homes are read from disk (`managed.ts`) even when the manager is not probed.
const notProbedNote: Record<Manager, string> = {
  homebrew: '',
  npm: '; nvm/fnm/pnpm roots are scanned from disk',
  pnpm: '; nvm/fnm/pnpm roots are scanned from disk',
  dpkg: '',
  rpm: '',
};
const failureMessage: Record<string, (manager: Manager) => string> = {
  'not-found': manager => `${manager} not probed (not in trusted dirs${notProbedNote[manager]})`,
  timeout: manager => `${manager} inventory unavailable (timed out)`,
  'too-large': manager => `${manager} inventory unavailable (output too large)`,
};
const unavailableMessage = (manager: Manager): string => `${manager} inventory unavailable`;

function isValidEntry(item: PackageEntry | undefined): item is PackageEntry {
  if (!item || typeof item.name !== 'string' || !/^[\w@./+-]{1,256}$/.test(item.name)) return false;
  return item.version === undefined || (typeof item.version === 'string' && item.version.length <= 128);
}

export async function packages(
  context: ScanContext,
  manager: Manager,
  entries: (value: unknown) => PackageEntry[],
  parse: (stdout: string) => unknown = JSON.parse,
): Promise<ReturnType<Adapter['scan']> extends Promise<infer T> ? T : never> {
  const result = await context.probe.run(manager);
  if (result.error) {
    // Manager absent from PATH entirely: nothing to report. Present but outside the trusted dirs: say so.
    if (result.error === 'not-found' && !(await context.fs.findOnPath(managerBinary[manager], context)).length) {
      return { tools: [], findings: [] };
    }
    const message = (failureMessage[result.error] ?? unavailableMessage)(manager);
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
      if (!isValidEntry(item)) {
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
