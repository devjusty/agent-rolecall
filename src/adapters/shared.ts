import { basename, join } from 'node:path';
import { type ParseError, parse as parseJsonc } from 'jsonc-parser';
import { parse as parseToml } from 'smol-toml';
import { parse as parseYaml } from 'yaml';
import { evidencePresence } from '../fs.js';
import type { Adapter, Basis, Component, Evidence, ScanContext, Tool } from '../model.js';
import { parseConfig } from './config-parsers.js';
import type { Located, Sink } from './sink.js';
import { addLinkedSkills, addSkillEntry } from './skills.js';

type Locations = {
  config: Located[];
  plain?: Located[];
  skills?: Located[];
  plugins?: Located[];
  hooks?: Located[];
  rules?: Located[];
  // Executable names looked up on PATH; `skipExecutables` lists exact paths that belong to another tool (e.g. a shim).
  executable?: string | string[];
  skipExecutables?: string[];
  // Directories whose presence alone is evidence (role `data`), e.g. an app's state folder; their contents are not read.
  data?: Located[];
  // Files other clients also read (project `.mcp.json`, another client's config, `AGENTS.md`). They are
  // scanned only when the tool's own files or executable already show it, so they never create a footprint.
  shared?: { config?: Located[]; plain?: Located[] };
};
type DirectoryKind = 'skill' | 'plugin' | 'hook' | 'config';
const directoryRole: Record<DirectoryKind, Basis> = { skill: 'skills', plugin: 'plugins', hook: 'hooks', config: 'rules' };

function addEvidence(sink: Sink, id: string, path: string, scope: Evidence['scope'], kind: Evidence['kind'], role?: Basis): Evidence {
  const source: Evidence = { path, scope, kind, detector: id, confidence: 'confirmed', ...(role && { role }) };
  sink.evidence.push(source);
  return source;
}

// Parses JSON(C) or TOML into a plain object; throws when malformed or not an object.
export function parseConfigObject(path: string, text: string): Record<string, unknown> {
  let data: unknown;
  if (path.endsWith('.toml')) data = parseToml(text);
  else if (path.endsWith('.yaml') || path.endsWith('.yml')) data = parseYaml(text);
  else {
    const errors: ParseError[] = [];
    data = parseJsonc(text, errors, { allowTrailingComma: true });
    if (errors.length) throw new Error('malformed');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('malformed');
  return data as Record<string, unknown>;
}

// A config file can declare any of these component kinds, so its read/parse findings concern all of them.
const configKinds: Component['kind'][] = ['mcp', 'lsp', 'plugin', 'hook'];

async function scanConfig(id: string, context: ScanContext, sink: Sink, location: Located): Promise<void> {
  const text = await context.fs.readText(location.path);
  const finding = (code: string, severity: 'warning' | 'info', message: string) =>
    sink.findings.push({ code, severity, message, path: location.path, toolId: id, kinds: [...configKinds] });
  if (text.error) return void finding('unreadable-config', 'warning', 'Configuration cannot be read');
  if (text.value === undefined) return;
  const source = addEvidence(sink, id, location.path, location.scope, 'config', 'config');
  sink.components.push({ kind: 'config', name: basename(location.path), source });
  if (!text.value.trim()) return void finding('empty-config', 'info', 'Configuration is empty');
  try {
    parseConfig(id, location.path, parseConfigObject(location.path, text.value), source, sink, context.cwd);
  } catch {
    finding('malformed-config', 'warning', 'Configuration is malformed');
  }
}

// Plugins/rules/hooks accept any entry except where a tool only accepts a type (Gemini extensions are dirs, rules are files).
function acceptsEntry(id: string, kind: DirectoryKind, type: string | undefined): boolean {
  if (kind === 'config') return type === 'file';
  return !(kind === 'plugin' && id === 'gemini-cli') || type === 'directory';
}

async function addEntry(
  id: string,
  context: ScanContext,
  sink: Sink,
  kind: DirectoryKind,
  path: string,
  entry: string,
  source: Evidence,
): Promise<void> {
  const type = (await context.fs.stat(path)).value;
  if (kind === 'skill') {
    if (type === 'directory') await addSkillEntry(context, sink, path, entry, source);
    return;
  }
  if (!acceptsEntry(id, kind, type)) return;
  sink.components.push({ kind, name: entry, source, referencedPath: path, status: 'present' });
  if (kind !== 'config') sink.capabilities.add(`${kind}s`);
}

async function scanDirectory(
  id: string,
  context: ScanContext,
  sink: Sink,
  kind: DirectoryKind,
  directory: Located,
  skillRoots: string[],
): Promise<void> {
  const listed = await context.fs.list(directory.path);
  if (listed.error) {
    sink.findings.push({
      code: 'unreadable-directory',
      severity: 'warning',
      message: `${kind} directory cannot be read`,
      path: directory.path,
      toolId: id,
      ...(kind !== 'config' && { kinds: [kind] }),
    });
    return;
  }
  if (!listed.value) return;
  const source = addEvidence(sink, id, directory.path, directory.scope, 'directory', directoryRole[kind]);
  for (const entry of listed.value) await addEntry(id, context, sink, kind, join(directory.path, entry), entry, source);
  if (kind === 'skill') await addLinkedSkills(context, sink, id, directory, source, skillRoots);
}

// Executables on PATH (minus paths owned by another tool) and data directories that exist.
async function scanPresence(id: string, context: ScanContext, sink: Sink, found: Locations): Promise<void> {
  const skip = new Set(found.skipExecutables);
  for (const name of [found.executable ?? []].flat()) {
    for (const path of await context.fs.findOnPath(name, context)) if (!skip.has(path)) addEvidence(sink, id, path, 'system', 'executable');
  }
  for (const { path, scope } of found.data || []) {
    if ((await context.fs.stat(path)).value === 'directory') addEvidence(sink, id, path, scope, 'directory', 'data');
  }
}

// Config files are parsed for components; plain files (instructions such as AGENTS.md) only count as present.
async function scanFiles(id: string, context: ScanContext, sink: Sink, files: { config?: Located[]; plain?: Located[] }): Promise<void> {
  for (const location of files.config || []) await scanConfig(id, context, sink, location);
  for (const location of files.plain || []) await scanPlain(id, context, sink, location);
}

export function agentAdapter(id: string, name: string, locations: (context: ScanContext) => Locations): Adapter {
  return {
    id,
    async scan(context) {
      const found = locations(context);
      const sink: Sink = { evidence: [], components: [], capabilities: new Set(), findings: [] };
      await scanPresence(id, context, sink, found);
      await scanFiles(id, context, sink, found);
      for (const [kind, directories] of directoryGroups(found)) {
        for (const directory of directories) await scanDirectory(id, context, sink, kind, directory, skillRoots(context, found));
      }
      if (sink.evidence.length && found.shared) await scanFiles(id, context, sink, found.shared);
      const tools: Tool[] = sink.evidence.length
        ? [
            {
              id,
              name,
              category: 'agent',
              ...evidencePresence(sink.evidence),
              evidence: sink.evidence,
              components: sink.components,
              capabilities: [...sink.capabilities].sort(),
              installSources: [],
            },
          ]
        : [];
      return { tools, findings: sink.findings };
    },
  };
}

function skillRoots(context: ScanContext, found: Locations): string[] {
  return [
    join(context.home, '.agents', 'skills'),
    join(context.home, '.config', 'agents', 'skills'),
    join(context.cwd, '.agents', 'skills'),
    ...(found.skills || []).map(item => item.path),
  ];
}

function directoryGroups(found: Locations) {
  return (
    [
      ['skill', found.skills],
      ['plugin', found.plugins],
      ['hook', found.hooks],
      ['config', found.rules],
    ] as const
  ).map(([kind, directories]) => [kind, directories || []] as const);
}

async function scanPlain(id: string, context: ScanContext, sink: Sink, location: Located): Promise<void> {
  if ((await context.fs.stat(location.path)).value !== 'file') return;
  const source = addEvidence(sink, id, location.path, location.scope, 'config', 'instructions');
  sink.components.push({ kind: 'config', name: basename(location.path), source });
}

const probeEvidence = { file: { kind: 'config', role: 'config' }, directory: { kind: 'directory', role: 'data' } } as const;

export type Probe = [path: string, scope: Evidence['scope'], type: 'file' | 'directory'];

// Developer-tool add-on detected only by on-disk footprint; executables/packages come from the catalog.
export function footprintAdapter(id: string, name: string, probes: (context: ScanContext) => Probe[]): Adapter {
  return {
    id,
    async scan(context) {
      const evidence: Evidence[] = [];
      for (const [path, scope, type] of probes(context)) {
        if ((await context.fs.stat(path)).value !== type) continue;
        evidence.push({ path, scope, ...probeEvidence[type], detector: id, confidence: 'confirmed' });
      }
      if (!evidence.length) return { tools: [], findings: [] };
      return {
        tools: [
          {
            id,
            name,
            category: 'developer-tool',
            ...evidencePresence(evidence),
            evidence,
            components: [],
            capabilities: [],
            installSources: [],
          },
        ],
        findings: [],
      };
    },
  };
}
