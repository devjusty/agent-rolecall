import { basename, dirname, join } from 'node:path';
import { type ParseError, parse as parseJsonc } from 'jsonc-parser';
import { parse as parseToml } from 'smol-toml';
import { parse as parseYaml } from 'yaml';
import { evidencePresence } from '../fs.js';
import type { Adapter, AdapterFinding, Basis, Component, Evidence, ScanContext, Tool } from '../model.js';
import { parseConfig } from './config-parsers.js';
import { checkMcpCommands } from './mcp-commands.js';
import { applyOffSettings } from './off-settings.js';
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
  // Launchers an app installs off PATH: each directory is searched for its own names (which may be too generic for PATH).
  executableDirs?: { path: string; names: string[] }[];
  // Launchers the adapter has already confirmed, for those a PATH lookup cannot check (Windows app execution aliases).
  launchers?: string[];
  // Directories whose presence alone is evidence (role `data`), e.g. an app's state folder; their contents are not read.
  data?: Located[];
  // Files and folders other clients also read (project `.mcp.json`, another client's config, `AGENTS.md`, a skills
  // folder two products share). They are scanned only when the tool's own files or executable already show it, so
  // they never create a footprint.
  shared?: { config?: Located[]; plain?: Located[]; skills?: Located[]; rules?: Located[]; plugins?: Located[]; data?: Located[] };
  projectRoot?: string;
  // MCP servers turned off by name in a file that is not one of these locations.
  offServers?: string[];
  // Problems met while working out these locations, e.g. a parent folder that cannot be listed.
  findings?: AdapterFinding[];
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
    parseConfig(id, location.path, parseConfigObject(location.path, text.value), source, sink, context);
  } catch {
    finding('malformed-config', 'warning', 'Configuration is malformed');
  }
}

// Tools that read only one type of file from their rules folders.
const ruleExtension: Record<string, string> = {
  codex: '.rules',
  'claude-code': '.md',
  cursor: '.mdc',
  grok: '.md',
  devin: '.md',
  windsurf: '.md',
};

// Tools whose plugins are always folders (Gemini calls them extensions).
const folderPlugins = new Set(['gemini-cli', 'grok']);

// Plugins/rules/hooks accept any entry except where a tool only accepts a type.
function acceptsEntry(id: string, kind: DirectoryKind, entry: string, type: string | undefined): boolean {
  if (kind === 'config') return type === 'file' && entry.endsWith(ruleExtension[id] ?? '');
  if (kind !== 'plugin' || !folderPlugins.has(id)) return true;
  // Grok Build keeps its marketplaces' own files beside the plugins.
  return type === 'directory' && !(id === 'grok' && entry === 'marketplaces');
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
  if (!acceptsEntry(id, kind, entry, type)) return;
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

// Launcher links whose program is gone, each once.
export function deadLauncherFindings(toolId: string, paths: string[]): AdapterFinding[] {
  const message = 'Launcher link points to a program that no longer exists';
  return [...new Set(paths)].map(path => ({ code: 'dead-launcher', severity: 'warning', message, path, toolId }));
}

// Executables on PATH and in `executableDirs`, minus paths owned by another tool.
async function scanExecutables(id: string, context: ScanContext, sink: Sink, found: Locations): Promise<void> {
  const searches = [
    { names: [found.executable ?? []].flat(), search: context },
    ...(found.executableDirs ?? []).map(dir => ({ names: dir.names, search: { ...context, env: { ...context.env, PATH: dir.path } } })),
  ];
  const paths: string[] = [...(found.launchers ?? [])];
  const dead: string[] = [];
  for (const { names, search } of searches) {
    for (const name of names) {
      paths.push(...(await context.fs.findOnPath(name, search)));
      dead.push(...(await context.fs.deadLinks(name, search)));
    }
  }
  const skip = new Set(found.skipExecutables);
  for (const path of new Set(paths)) if (!skip.has(path)) addEvidence(sink, id, path, 'system', 'executable');
  const gone = dead.filter(path => !skip.has(path));
  sink.findings.push(...deadLauncherFindings(id, gone));
}

// Data directories whose presence alone is evidence.
async function scanData(id: string, context: ScanContext, sink: Sink, data: Located[]): Promise<void> {
  for (const { path, scope } of data) {
    if ((await context.fs.stat(path)).value === 'directory') addEvidence(sink, id, path, scope, 'directory', 'data');
  }
}

// The current directory and its parents up to the workspace root (the nearest folder with `.git`), for tools that read
// project files at each of those levels. Without a `.git` below the home directory, only the current directory.
export async function workspaceDirs(context: ScanContext): Promise<string[]> {
  const dirs: string[] = [];
  for (let dir = context.cwd; ; dir = dirname(dir)) {
    dirs.push(dir);
    if ((await context.fs.stat(join(dir, '.git'))).value) return dirs;
    if (dir === context.home || dirname(dir) === dir) return [context.cwd];
  }
}

// Config files are parsed for components; plain files (instructions such as AGENTS.md) only count as present.
async function scanFiles(id: string, context: ScanContext, sink: Sink, files: { config?: Located[]; plain?: Located[] }): Promise<void> {
  for (const location of files.config || []) await scanConfig(id, context, sink, location);
  for (const location of files.plain || []) await scanPlain(id, context, sink, location);
}

export function agentAdapter(id: string, name: string, locations: (context: ScanContext) => Locations | Promise<Locations>): Adapter {
  return {
    id,
    async scan(context) {
      const found = await locations(context);
      const sink: Sink = {
        evidence: [],
        components: [],
        capabilities: new Set(),
        findings: [...(found.findings ?? [])],
        projectRoot: found.projectRoot,
        offServers: found.offServers?.map(name => ({ name })),
      };
      await scanExecutables(id, context, sink, found);
      await scanData(id, context, sink, found.data ?? []);
      await scanFiles(id, context, sink, found);
      await scanDirectories(id, context, sink, found, found);
      if (sink.evidence.length && found.shared) {
        await scanData(id, context, sink, found.shared.data ?? []);
        await scanFiles(id, context, sink, found.shared);
        await scanDirectories(id, context, sink, found.shared, found);
      }
      applyOffSettings(sink);
      await checkMcpCommands(id, context, sink);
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

// Folders a linked skill may point into. The project's shared root is trusted at each level up to the repository root, so a
// link reads the same from any folder of the repository. So are the project's own installed packages, which can ship skills.
async function skillRoots(context: ScanContext, found: Locations): Promise<string[]> {
  const levels = await workspaceDirs(context);
  return [
    join(context.home, '.agents', 'skills'),
    join(context.home, '.config', 'agents', 'skills'),
    ...levels.flatMap(dir => [join(dir, '.agents', 'skills'), join(dir, 'node_modules')]),
    ...[...(found.skills || []), ...(found.shared?.skills || [])].map(item => item.path),
  ];
}

// Scans the skill/plugin/hook/rule folders of `group` (the tool's own locations, or its shared ones).
async function scanDirectories(id: string, context: ScanContext, sink: Sink, group: DirectoryLocations, found: Locations): Promise<void> {
  const roots = await skillRoots(context, found);
  for (const [kind, directories] of directoryGroups(group)) {
    for (const directory of directories) await scanDirectory(id, context, sink, kind, directory, roots);
  }
}

type DirectoryLocations = Pick<Locations, 'skills' | 'plugins' | 'hooks' | 'rules'>;

function directoryGroups(found: DirectoryLocations) {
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

const probeEvidence = {
  file: { kind: 'config', role: 'config' },
  directory: { kind: 'directory', role: 'data' },
  skill: { kind: 'directory', role: 'skills' },
} as const;

// A `skill` probe names the skill's folder and matches only when it holds a SKILL.md.
export type Probe = [path: string, scope: Evidence['scope'], type: keyof typeof probeEvidence];

async function probeMatches(context: ScanContext, [path, , type]: Probe): Promise<boolean> {
  if (type === 'skill') return (await context.fs.stat(join(path, 'SKILL.md'))).value === 'file';
  return (await context.fs.stat(path)).value === type;
}

// Project probes for the config files `names` in the first of `dirs` that holds any of them, for tools that use the
// nearest config. Pass `workspaceDirs()` for a tool that looks in each folder up to the repository root.
export async function nearestConfig(context: ScanContext, dirs: string[], names: string[]): Promise<Probe[]> {
  for (const dir of dirs) {
    const probes = names.map((name): Probe => [join(dir, name), 'project', 'file']);
    const matches = await Promise.all(probes.map(probe => probeMatches(context, probe)));
    if (matches.includes(true)) return probes.filter((_, index) => matches[index]);
  }
  return [];
}

// Developer-tool add-on detected only by on-disk footprint; executables/packages come from the catalog.
export function footprintAdapter(id: string, name: string, probes: (context: ScanContext) => Probe[] | Promise<Probe[]>): Adapter {
  return {
    id,
    async scan(context) {
      const evidence: Evidence[] = [];
      for (const probe of await probes(context)) {
        if (!(await probeMatches(context, probe))) continue;
        const [path, scope, type] = probe;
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
