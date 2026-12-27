import { join } from 'node:path';
import type { Adapter, Evidence, ScanContext, Tool } from '../model.js';
import { copilotHome } from './copilot.js';
import { crushUserDir } from './crush.js';
import { claudeLspFiles } from './lsp-claude.js';
import { opencodeConfigFiles } from './opencode.js';
import { parseConfigObject } from './shared.js';
import type { Sink } from './sink.js';

// Opt-in (--lsp) inventory of the language servers an agent's config declares. Names only, never commands or env.
// Emits tools under the agent's own id so scan() merges the components onto the agent entry.
export type LspFile = {
  toolId: string;
  toolName: string;
  path: string;
  scope: Evidence['scope'];
  // True when the agent adapter already reads this file: no evidence or findings here, so nothing is reported twice.
  shared: boolean;
  // Evidence only when the file declares at least one server (Claude plugin manifests, which every plugin has).
  evidenceOnlyWithServers?: boolean;
  servers: (object: Record<string, unknown>) => unknown;
  // For files the tool merges, given from lowest to highest precedence: the names turned off so far, shared by them.
  turnedOff?: Set<string>;
};

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

// Applies a merged file's `disabled` to the names so far; a server turned off is dropped if an earlier file added it.
function mergeDisabled(sink: Sink, name: string, disabled: unknown, turnedOff?: Set<string>): boolean {
  if (!turnedOff) return disabled === true;
  if (disabled === false) turnedOff.delete(name);
  if (disabled === true) {
    turnedOff.add(name);
    sink.components = sink.components.filter(c => c.kind !== 'lsp' || c.name !== name);
  }
  return turnedOff.has(name);
}

// Adds each enabled server once per tool and scope; returns how many enabled servers the file declares.
function addLspServers(sink: Sink, source: Evidence, servers: unknown, turnedOff?: Set<string>): number {
  if (!isObject(servers)) return 0;
  let declared = 0;
  for (const [name, entry] of Object.entries(servers)) {
    if (!isObject(entry) || mergeDisabled(sink, name, entry.disabled, turnedOff)) continue;
    declared++;
    const duplicate = sink.components.some(c => c.kind === 'lsp' && c.name === name && c.source.scope === source.scope);
    if (!duplicate) sink.components.push({ kind: 'lsp', name, source });
  }
  return declared;
}

async function readLspFile(context: ScanContext, file: LspFile, sink: Sink): Promise<void> {
  const text = await context.fs.readText(file.path);
  const finding = (code: string, severity: 'warning' | 'info', message: string) => {
    if (!file.shared) sink.findings.push({ code, severity, message, path: file.path, toolId: file.toolId, kinds: ['lsp'] });
  };
  if (text.error) return void finding('unreadable-config', 'warning', 'Configuration cannot be read');
  if (text.value === undefined) return;
  const source: Evidence = {
    path: file.path,
    scope: file.scope,
    kind: 'config',
    role: 'config',
    detector: 'lsp',
    confidence: 'confirmed',
  };
  const record = () => {
    if (!file.shared) sink.evidence.push(source);
  };
  if (!file.evidenceOnlyWithServers) record();
  if (!text.value.trim()) return void finding('empty-config', 'info', 'Configuration is empty');
  let object: Record<string, unknown>;
  try {
    object = parseConfigObject(file.path, text.value);
  } catch {
    return void finding('malformed-config', 'warning', 'Configuration is malformed');
  }
  const declared = addLspServers(sink, source, file.servers(object), file.turnedOff);
  if (file.evidenceOnlyWithServers && declared) record();
}

async function lspFiles(context: ScanContext): Promise<LspFile[]> {
  const files: LspFile[] = [];
  const add = (
    toolId: string,
    toolName: string,
    servers: LspFile['servers'],
    shared: boolean,
    scope: Evidence['scope'],
    paths: string[],
  ) => {
    for (const path of paths) files.push({ toolId, toolName, path, scope, shared, servers });
  };
  const openCode = (o: Record<string, unknown>) => o.lsp;
  const turnedOff = new Set<string>();
  for (const { path, scope } of await opencodeConfigFiles(context))
    files.push({ toolId: 'opencode', toolName: 'OpenCode', path, scope, shared: true, servers: openCode, turnedOff });
  const crush = (o: Record<string, unknown>) => o.lsp;
  add('crush', 'Crush', crush, true, 'user', [join(crushUserDir(context), 'crush.json')]);
  add('crush', 'Crush', crush, true, 'project', [join(context.cwd, '.crush.json'), join(context.cwd, 'crush.json')]);
  const copilot = (o: Record<string, unknown>) => o.lspServers;
  add('copilot-cli', 'GitHub Copilot CLI', copilot, true, 'user', [join(copilotHome(context), 'lsp-config.json')]);
  add('copilot-cli', 'GitHub Copilot CLI', copilot, false, 'project', [join(context.cwd, '.github', 'lsp.json')]);
  add('kiro', 'Kiro', o => o.languages, false, 'project', [join(context.cwd, '.kiro', 'settings', 'lsp.json')]);
  return files;
}

function toTool(id: string, name: string, sink: Sink): Tool {
  return {
    id,
    name,
    category: 'agent',
    installed: false,
    footprint: sink.evidence.length > 0,
    evidence: sink.evidence,
    components: sink.components,
    capabilities: sink.components.length ? ['lsp-servers'] : [],
    installSources: [],
  };
}

export const lspAdapter: Adapter = {
  id: 'lsp',
  async scan(context) {
    const sinks = new Map<string, { name: string; sink: Sink }>();
    const findings: Sink['findings'] = [];
    const sinkFor = (id: string, name: string): Sink => {
      const entry = sinks.get(id) ?? { name, sink: { evidence: [], components: [], capabilities: new Set<string>(), findings } };
      sinks.set(id, entry);
      return entry.sink;
    };
    const files = [...(await lspFiles(context)), ...(await claudeLspFiles(context, sinkFor('claude-code', 'Claude Code')))];
    for (const file of files) await readLspFile(context, file, sinkFor(file.toolId, file.toolName));
    const tools = [...sinks.entries()]
      .filter(([, { sink }]) => sink.evidence.length || sink.components.length)
      .map(([id, { name, sink }]) => toTool(id, name, sink));
    return { tools, findings };
  },
};
