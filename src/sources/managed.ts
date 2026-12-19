import { join } from 'node:path';
import { catalog, classify, type PackageSource } from '../catalog.js';
import type { Adapter, Evidence, Finding, ScanContext, Tool } from '../model.js';

const MAX_VERSIONS = 64;
const NAME = /^[\w@./-]{1,256}$/;

type Result = { tools: Tool[]; findings: Finding[] };

function malformed(result: Result): void {
  result.findings.push({ code: 'malformed-package-metadata', severity: 'warning', message: 'managed Node package metadata was invalid' });
}

function unreadable(result: Result): void {
  if (result.findings.some(finding => finding.code === 'package-source-unreadable')) return;
  result.findings.push({
    code: 'package-source-unreadable',
    severity: 'info',
    message: 'managed Node package directories could not be read',
  });
}

function validVersion(value: unknown): value is string | undefined {
  return value === undefined || (typeof value === 'string' && value.length <= 128);
}

function addTool(result: Result, source: 'npm' | 'pnpm', name: string, version: string | undefined, path: string): void {
  const product = classify(source, name);
  if (!product) return;
  const evidence: Evidence = { path, detector: 'managed', confidence: 'confirmed', scope: 'user', kind: 'package' };
  result.tools.push({
    id: product.id,
    name: product.name,
    category: product.category,
    installed: true,
    footprint: false,
    evidence: [evidence],
    components: [],
    capabilities: [],
    version,
    installSources: [source],
  });
}

function names(source: PackageSource): string[] {
  return catalog.flatMap(entry => entry.packages[source] ?? []).filter(name => NAME.test(name));
}

function nvmRoots(context: ScanContext): string[] {
  if (context.env.NVM_DIR) return [context.env.NVM_DIR];
  return [join(context.home, '.nvm'), join(context.env.XDG_CONFIG_HOME || join(context.home, '.config'), 'nvm')];
}

function fnmRoots(context: ScanContext): string[] {
  if (context.env.FNM_DIR) return [context.env.FNM_DIR];
  return [
    join(context.env.XDG_DATA_HOME || join(context.home, '.local/share'), 'fnm'),
    join(context.home, '.fnm'),
    ...(context.platform === 'darwin' ? [join(context.home, 'Library/Application Support/fnm')] : []),
  ];
}

async function scanNpmModules(context: ScanContext, dir: string, result: Result): Promise<void> {
  for (const name of names('npm')) {
    const path = join(dir, name, 'package.json');
    const file = await context.fs.readText(path);
    if (file.error) {
      unreadable(result);
      continue;
    }
    if (file.value === undefined) continue;
    try {
      const version = (JSON.parse(file.value) as { version?: unknown })?.version;
      if (!validVersion(version)) {
        malformed(result);
        continue;
      }
      addTool(result, 'npm', name, version, path);
    } catch {
      malformed(result);
    }
  }
}

async function scanNode(context: ScanContext, versionsDir: string, modulesFor: (version: string) => string, result: Result): Promise<void> {
  const listed = await context.fs.list(versionsDir);
  if (listed.error) {
    unreadable(result);
    return;
  }
  for (const version of (listed.value ?? []).slice(0, MAX_VERSIONS)) {
    await scanNpmModules(context, modulesFor(version), result);
  }
}

function pnpmRoots(context: ScanContext): string[] {
  if (context.env.PNPM_HOME) return [context.env.PNPM_HOME];
  return [
    join(context.env.XDG_DATA_HOME || join(context.home, '.local/share'), 'pnpm'),
    ...(context.platform === 'darwin' ? [join(context.home, 'Library/pnpm')] : []),
  ];
}

function lockfileVersion(lock: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`^ {6}['"]?${escaped}['"]?:\\n(?: {8}[^\\n]*\\n)*? {8}version: ([^\\s(]+)`, 'm').exec(
    lock.split(/^packages:/m)[0],
  );
  return match && validVersion(match[1]) ? match[1] : undefined;
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Dependency map of a package.json: undefined when absent, null when the file or field is malformed.
function parseDependencies(text: string): object | undefined | null {
  try {
    const dependencies = (JSON.parse(text) as { dependencies?: unknown })?.dependencies;
    if (dependencies === undefined) return undefined;
    return isObject(dependencies) ? dependencies : null;
  } catch {
    return null;
  }
}

async function scanPnpmInstall(context: ScanContext, dir: string, result: Result): Promise<boolean> {
  const path = join(dir, 'package.json');
  const file = await context.fs.readText(path);
  if (file.error) {
    unreadable(result);
    return true;
  }
  if (file.value === undefined) return false;
  const dependencies = parseDependencies(file.value);
  if (dependencies === undefined) return true;
  if (dependencies === null) {
    malformed(result);
    return true;
  }
  const lock = (await context.fs.readText(join(dir, 'pnpm-lock.yaml'))).value;
  for (const name of Object.keys(dependencies)) {
    if (!NAME.test(name) || !classify('pnpm', name)) continue;
    addTool(result, 'pnpm', name, lock === undefined ? undefined : lockfileVersion(lock, name), path);
  }
  return true;
}

async function scanPnpm(context: ScanContext, root: string, result: Result): Promise<void> {
  const global = join(root, 'global');
  const listed = await context.fs.list(global);
  if (listed.error) {
    unreadable(result);
    return;
  }
  for (const dir of (listed.value ?? []).slice(0, MAX_VERSIONS)) {
    // pnpm 10 keeps the install in global/<n>; pnpm 11 nests installs in global/v11/<id>.
    if (await scanPnpmInstall(context, join(global, dir), result)) continue;
    const nested = await context.fs.list(join(global, dir));
    if (nested.error) {
      unreadable(result);
      continue;
    }
    for (const child of (nested.value ?? []).slice(0, MAX_VERSIONS)) await scanPnpmInstall(context, join(global, dir, child), result);
  }
}

export const managedAdapter: Adapter = {
  id: 'managed',
  async scan(context) {
    const result: Result = { tools: [], findings: [] };
    for (const root of nvmRoots(context)) {
      const versions = join(root, 'versions/node');
      await scanNode(context, versions, version => join(versions, version, 'lib/node_modules'), result);
    }
    for (const root of fnmRoots(context)) {
      const versions = join(root, 'node-versions');
      await scanNode(context, versions, version => join(versions, version, 'installation/lib/node_modules'), result);
    }
    for (const root of pnpmRoots(context)) await scanPnpm(context, root, result);
    return result;
  },
};
