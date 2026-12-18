import { join } from 'node:path';
import { catalog, classify, type PackageSource } from '../catalog.js';
import type { Adapter, Evidence, Finding, ScanContext, Tool } from '../model.js';

const MAX_VERSIONS = 64;
const NAME = /^[\w@./-]{1,256}$/;

type Result = { tools: Tool[]; findings: Finding[] };

function malformed(result: Result): void {
  result.findings.push({ code: 'malformed-package-metadata', severity: 'warning', message: 'managed Node package metadata was invalid' });
}

function validVersion(value: unknown): value is string | undefined {
  return value === undefined || (typeof value === 'string' && value.length <= 128);
}

function addTool(result: Result, source: 'npm' | 'pnpm', name: string, version: string | undefined, path: string): void {
  const product = classify(source, name);
  if (!product) return;
  const evidence: Evidence = { path, detector: 'managed', confidence: 'confirmed', scope: 'user', kind: 'package' };
  result.tools.push({ id: product.id, name: product.name, category: product.category, status: 'installed',
    evidence: [evidence], components: [], capabilities: [], version, installSources: [source] });
}

function names(source: PackageSource): string[] {
  return catalog.flatMap(entry => entry.packages[source] ?? []).filter(name => NAME.test(name));
}

function nvmRoots(context: ScanContext): string[] {
  return [context.env.NVM_DIR || join(context.home, '.nvm')];
}

function fnmRoots(context: ScanContext): string[] {
  if (context.env.FNM_DIR) return [context.env.FNM_DIR];
  return [join(context.home, '.local/share/fnm'), join(context.home, '.fnm'),
    ...(context.platform === 'darwin' ? [join(context.home, 'Library/Application Support/fnm')] : [])];
}

async function scanNpmModules(context: ScanContext, dir: string, result: Result): Promise<void> {
  for (const name of names('npm')) {
    const path = join(dir, name, 'package.json');
    const file = await context.fs.readText(path);
    if (file.error) { malformed(result); continue; }
    if (file.value === undefined) continue;
    try {
      const version = (JSON.parse(file.value) as { version?: unknown })?.version;
      if (!validVersion(version)) { malformed(result); continue; }
      addTool(result, 'npm', name, version, path);
    } catch { malformed(result); }
  }
}

async function scanNode(context: ScanContext, versionsDir: string, modulesFor: (version: string) => string, result: Result): Promise<void> {
  const listed = await context.fs.list(versionsDir);
  if (listed.error) { malformed(result); return; }
  for (const version of (listed.value ?? []).slice(0, MAX_VERSIONS)) {
    await scanNpmModules(context, modulesFor(version), result);
  }
}

export const adapter: Adapter = {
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
    return result;
  },
};
