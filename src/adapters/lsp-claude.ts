import { isAbsolute, join, normalize, relative, sep } from 'node:path';
import type { Evidence, ScanContext } from '../model.js';
import { claudeConfigDir } from './claude.js';
import type { LspFile } from './lsp.js';
import { parseConfigObject } from './shared.js';
import type { Sink } from './sink.js';

type Json = Record<string, unknown>;
type Settings = { scope: Evidence['scope']; object: Json };

const isObject = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);

// Claude Code settings precedence: later entries (higher precedence) override earlier ones per plugin key.
export function enabledClaudePlugins(settings: Settings[]): Map<string, Evidence['scope']> {
  const decided = new Map<string, { enabled: boolean; scope: Evidence['scope'] }>();
  for (const { scope, object } of settings) {
    if (!isObject(object.enabledPlugins)) continue;
    for (const [key, value] of Object.entries(object.enabledPlugins))
      if (typeof value === 'boolean') decided.set(key, { enabled: value, scope });
  }
  return new Map([...decided].filter(([, d]) => d.enabled).map(([key, d]) => [key, d.scope]));
}

// Settings files are read by the Claude adapter already, so problems with them are not reported here.
async function readSettings(context: ScanContext, path: string, scope: Evidence['scope']): Promise<Settings | undefined> {
  const text = await context.fs.readText(path);
  if (!text.value?.trim()) return undefined;
  try {
    return { scope, object: parseConfigObject(path, text.value) };
  } catch {
    return undefined;
  }
}

// installed_plugins.json is read only here: evidence plus the generic config findings.
async function readIndex(context: ScanContext, path: string, sink: Sink): Promise<Json | undefined> {
  const text = await context.fs.readText(path);
  const finding = (code: string, severity: 'warning' | 'info', message: string) =>
    sink.findings.push({ code, severity, message, path, toolId: 'claude-code', kinds: ['lsp'] });
  if (text.error) return void finding('unreadable-config', 'warning', 'Configuration cannot be read');
  if (text.value === undefined) return undefined;
  sink.evidence.push({ path, scope: 'user', kind: 'config', role: 'config', detector: 'lsp', confidence: 'confirmed' });
  if (!text.value.trim()) return void finding('empty-config', 'info', 'Configuration is empty');
  try {
    const index = parseConfigObject(path, text.value);
    return isObject(index.plugins) ? index.plugins : undefined;
  } catch {
    return void finding('malformed-config', 'warning', 'Configuration is malformed');
  }
}

function insideCache(cacheRoot: string, installPath: unknown): installPath is string {
  if (typeof installPath !== 'string' || !isAbsolute(installPath)) return false;
  const rel = relative(cacheRoot, normalize(installPath));
  return !!rel && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

// Active install dirs for one plugin key: user installs, and project or local installs for the current cwd only.
function installPaths(context: ScanContext, cacheRoot: string, records: unknown): string[] {
  if (!Array.isArray(records)) return [];
  return records
    .filter(isObject)
    .filter(r => r.scope === 'user' || ((r.scope === 'project' || r.scope === 'local') && r.projectPath === context.cwd))
    .map(r => r.installPath)
    .filter(path => insideCache(cacheRoot, path))
    .map(path => normalize(path as string));
}

// `lspServers` inline object, or the inline objects of an array; path strings are not followed.
function manifestServers(object: Json): Json | undefined {
  const value = object.lspServers;
  if (isObject(value)) return value;
  if (!Array.isArray(value)) return undefined;
  return Object.assign({}, ...value.filter(isObject));
}

export async function claudeLspFiles(context: ScanContext, sink: Sink): Promise<LspFile[]> {
  const settings = await Promise.all([
    readSettings(context, join(claudeConfigDir(context), 'settings.json'), 'user'),
    readSettings(context, join(context.cwd, '.claude', 'settings.json'), 'project'),
    readSettings(context, join(context.cwd, '.claude', 'settings.local.json'), 'project'),
  ]);
  const enabled = enabledClaudePlugins(settings.filter((s): s is Settings => !!s));
  if (!enabled.size) return [];
  const pluginsRoot = join(claudeConfigDir(context), 'plugins');
  const override = context.env.CLAUDE_CODE_PLUGIN_CACHE_DIR;
  const cacheRoot = override && isAbsolute(override) ? override : join(pluginsRoot, 'cache');
  const index = await readIndex(context, join(pluginsRoot, 'installed_plugins.json'), sink);
  if (!index) return [];
  const files: LspFile[] = [];
  const file = (path: string, scope: Evidence['scope'], servers: LspFile['servers'], manifest = false): LspFile => ({
    toolId: 'claude-code',
    toolName: 'Claude Code',
    path,
    scope,
    shared: false,
    evidenceOnlyWithServers: manifest,
    servers,
  });
  for (const [key, scope] of enabled) {
    for (const dir of installPaths(context, cacheRoot, index[key])) {
      files.push(file(join(dir, '.lsp.json'), scope, object => object));
      // Every plugin has a manifest: it becomes evidence only when it declares LSP servers.
      files.push(file(join(dir, '.claude-plugin', 'plugin.json'), scope, manifestServers, true));
    }
  }
  return files;
}
