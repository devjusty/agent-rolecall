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
  result.findings.push({ code: 'package-source-unreadable', severity: 'info', message: 'managed Node package directories could not be read' });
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
    if (file.error) { unreadable(result); continue; }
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
  if (listed.error) { unreadable(result); return; }
  for (const version of (listed.value ?? []).slice(0, MAX_VERSIONS)) {
    await scanNpmModules(context, modulesFor(version), result);
  }
}

function pnpmRoots(context: ScanContext): string[] {
  if (context.env.PNPM_HOME) return [context.env.PNPM_HOME];
  return [join(context.home, '.local/share/pnpm'), ...(context.platform === 'darwin' ? [join(context.home, 'Library/pnpm')] : [])];
}

async function scanPnpm(context: ScanContext, root: string, result: Result): Promise<void> {
  const global = join(root, 'global');
  const listed = await context.fs.list(global);
  if (listed.error) { unreadable(result); return; }
  for (const dir of (listed.value ?? []).slice(0, MAX_VERSIONS)) {
    const path = join(global, dir, 'package.json');
    const file = await context.fs.readText(path);
    if (file.error) { unreadable(result); continue; }
    if (file.value === undefined) continue;
    let dependencies: unknown;
    try { dependencies = (JSON.parse(file.value) as { dependencies?: unknown })?.dependencies; }
    catch { malformed(result); continue; }
    if (dependencies === undefined) continue;
    if (!dependencies || typeof dependencies !== 'object' || Array.isArray(dependencies)) { malformed(result); continue; }
    const store = (await context.fs.list(join(global, dir, 'node_modules/.pnpm'))).value ?? [];
    for (const name of Object.keys(dependencies)) {
      if (!NAME.test(name) || !classify('pnpm', name)) continue;
      const prefix = `${name.replace('/', '+')}@`;
      const entry = store.find(item => item.startsWith(prefix));
      const version = entry?.slice(prefix.length).split('_')[0];
      addTool(result, 'pnpm', name, version && validVersion(version) ? version : undefined, path);
    }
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
    for (const root of pnpmRoots(context)) await scanPnpm(context, root, result);
    return result;
  },
};
