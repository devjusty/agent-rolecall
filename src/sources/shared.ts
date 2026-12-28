import type { PackageSource } from '../catalog.js';
import type { Adapter, AdapterFinding, ScanContext, Tool } from '../model.js';
import { PROBED_PACKAGE_NAME, packageTool, validVersion } from './package-record.js';

type Manager = 'homebrew' | 'npm' | 'pnpm' | 'dpkg' | 'rpm';
type PackageEntry = { source: PackageSource; name: string; version?: string };

const managerBinary = { homebrew: 'brew', npm: 'npm', pnpm: 'pnpm', dpkg: 'dpkg-query', rpm: 'rpm' } as const;
// npm/pnpm globals under nvm, fnm and pnpm homes are read from disk (`managed.ts`) even when the manager is not probed.
// The pnpm finding is dropped when that read was complete (`covered`), so its note only appears when it was not.
const notProbedNote: Record<Manager, string> = {
  homebrew: '',
  npm: '; nvm/fnm/pnpm roots are scanned from disk',
  pnpm: '; its global packages could not be read from disk',
  dpkg: '',
  rpm: '',
};
const failureMessage: Record<string, (manager: Manager, platform: NodeJS.Platform) => string> = {
  'not-found': (manager, platform) =>
    `${manager} not probed (${platform === 'win32' ? 'no manager is run on Windows' : 'not in trusted dirs'}${notProbedNote[manager]})`,
  timeout: manager => `${manager} inventory unavailable (timed out)`,
  'too-large': manager => `${manager} inventory unavailable (output too large)`,
};
const unavailableMessage = (manager: Manager): string => `${manager} inventory unavailable`;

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
    const message = (failureMessage[result.error] ?? unavailableMessage)(manager, context.platform);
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
  const findings: AdapterFinding[] = [];
  try {
    for (const item of entries(parsed).slice(0, 10000)) {
      if (!item || typeof item.name !== 'string' || !PROBED_PACKAGE_NAME.test(item.name) || !validVersion(item.version)) {
        findings.push({ code: 'malformed-package-metadata', severity: 'warning', message: `${manager} returned an invalid package entry` });
        continue;
      }
      const tool = packageTool(
        item.source,
        item.name,
        item.version,
        {
          path: `${manager}:${item.name}`,
          detector: manager,
          scope: 'system',
          ...(manager === 'npm' ? { node: { manager: 'system' } } : {}),
        },
        manager,
      );
      if (tool) tools.push(tool);
    }
  } catch {
    findings.push({ code: 'malformed-package-metadata', severity: 'warning', message: `${manager} returned unsupported metadata` });
  }
  return { tools, findings };
}
