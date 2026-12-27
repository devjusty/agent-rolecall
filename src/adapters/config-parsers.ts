import { basename, dirname } from 'node:path';
import type { Evidence } from '../model.js';
import type { Sink } from './sink.js';

type Json = Record<string, unknown>;
type Parser = (object: Json, source: Evidence, sink: Sink, path: string) => void;

const isObject = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);

function pluginIdentifier(value: unknown): string {
  if (typeof value !== 'string') return '[unverified plugin]';
  // `name@git+https://...` / `name@https://...`: keep only the name, never the URL.
  const name = value.replace(/@(?:git\+|https?:|ssh:|file:|github:).*$/i, '');
  return /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?:@[a-z0-9][a-z0-9._-]*)?$/i.test(name) ? name : '[unverified plugin]';
}

function addHook(sink: Sink, source: Evidence, name: string): void {
  sink.components.push({ kind: 'hook', name, source, status: 'unverified' });
  sink.capabilities.add('hooks');
}

function addPlugin(sink: Sink, source: Evidence, name: string, status: 'present' | 'unverified'): void {
  sink.components.push({ kind: 'plugin', name, source, status });
  sink.capabilities.add('plugins');
}

export function addMcpServers(sink: Sink, source: Evidence, servers: Json, profile?: string): void {
  let found = false;
  for (const name of Object.keys(servers)) {
    if (!isObject(servers[name])) continue;
    sink.components.push({ kind: 'mcp', name, source, ...(profile && { profile }) });
    found = true;
  }
  if (found) sink.capabilities.add('mcp-servers');
}

// Hook event names under `hooks`, mapped through `normalize` (undefined drops an unknown event).
function addHooks(object: Json, source: Evidence, sink: Sink, normalize: (key: string) => string | undefined = key => key): void {
  if (!isObject(object.hooks)) return;
  for (const key of Object.keys(object.hooks)) {
    const event = normalize(key);
    if (event) addHook(sink, source, event);
  }
}

const allowlist =
  (events: string[]) =>
  (key: string): string | undefined =>
    events.includes(key) ? key : undefined;

const crushEvents = [
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'PermissionResult',
  'SessionStart',
  'SessionEnd',
  'TurnStart',
  'TurnEnd',
  'StopFailure',
  'Interrupt',
  'PreCompact',
  'PostCompact',
];
const geminiEvents = [
  'SessionStart',
  'SessionEnd',
  'BeforeAgent',
  'AfterAgent',
  'BeforeModel',
  'AfterModel',
  'BeforeToolSelection',
  'BeforeTool',
  'AfterTool',
  'PreCompress',
  'Notification',
];
// Codex's event names (codex-rs/protocol/src/hooks.rs). It ignores any other key, and `hooks.state` in config.toml is
// the user's trust record, not an event.
const codexEvents = [
  'PreModelRequest',
  'PostModelRequest',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'PreCompact',
  'PostCompact',
  'SessionStart',
  'SessionEnd',
  'UserPromptSubmit',
  'SubagentStart',
  'SubagentStop',
  'Stop',
  'Interrupt',
];
const antigravityEvents = new Set(['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop']);

function antigravityHooks(object: Json, source: Evidence, sink: Sink, path: string): void {
  if (basename(path) !== 'hooks.json') return;
  const events = new Set<string>();
  for (const [key, value] of Object.entries(object)) {
    if (antigravityEvents.has(key)) events.add(key);
    else if (isObject(value)) for (const nested of Object.keys(value)) if (antigravityEvents.has(nested)) events.add(nested);
  }
  for (const event of events) addHook(sink, source, event);
}

const hookParsers: Record<string, Parser> = {
  'claude-code': (object, source, sink) => addHooks(object, source, sink),
  cursor: (object, source, sink) => {
    addHooks(object, source, sink);
    if (isObject(object.hooks)) sink.capabilities.add('hooks'); // kept even when the hooks object is empty
  },
  crush: (object, source, sink) =>
    addHooks(object, source, sink, key => crushEvents.find(name => name.toLowerCase() === key.replaceAll('_', '').toLowerCase())),
  codex: (object, source, sink) => addHooks(object, source, sink, allowlist(codexEvents)),
  'gemini-cli': (object, source, sink) => addHooks(object, source, sink, allowlist(geminiEvents)),
  antigravity: antigravityHooks,
  'antigravity-ide': antigravityHooks,
  'antigravity-cli': antigravityHooks,
};

const pluginParsers: Record<string, Parser> = {
  'claude-code': (object, source, sink) => {
    if (!isObject(object.enabledPlugins)) return;
    for (const [name, enabled] of Object.entries(object.enabledPlugins)) {
      if (enabled === true) addPlugin(sink, source, pluginIdentifier(name), 'unverified');
    }
  },
  // V1 `plugin` (string | [name, options]) and V2 `plugins` (string | { package, options }).
  opencode: (object, source, sink) => {
    for (const list of [object.plugin, object.plugins]) {
      if (!Array.isArray(list)) continue;
      sink.capabilities.add('plugins');
      for (const entry of list) {
        const spec = Array.isArray(entry) ? entry[0] : isObject(entry) ? entry.package : entry;
        if (typeof spec === 'string') addPlugin(sink, source, pluginIdentifier(spec), 'unverified');
      }
    }
  },
};

// Adds the hooks and plugins an agent's parsed config declares (names only, never values or commands).
function serverMap(object: Json, key: string): Json | undefined {
  return isObject(object[key]) ? object[key] : undefined;
}

function nestedServerMap(object: Json, parent: string, key: string): Json | undefined {
  const nested = object[parent];
  return isObject(nested) ? serverMap(nested, key) : undefined;
}

function currentProjectServers(object: Json, cwd: string): Json | undefined {
  const projects = object.projects;
  const project = isObject(projects) ? projects[cwd] : undefined;
  return isObject(project) ? serverMap(project, 'mcpServers') : undefined;
}

// `~/.claude.json`: local-scope servers sit under the current project's entry (reported as project scope), and
// Claude Code's user-scope servers (`claude mcp add --scope user`) under the top-level `mcpServers` key.
// Grok Build reads the file for Claude compatibility; only the current-project entry is documented for it.
function addClaudeJsonServers(id: string, object: Json, source: Evidence, sink: Sink, cwd: string): void {
  const local = currentProjectServers(object, cwd);
  if (local) addMcpServers(sink, { ...source, scope: 'project' }, local);
  const user = id === 'claude-code' ? serverMap(object, 'mcpServers') : undefined;
  if (user) addMcpServers(sink, source, user);
}

// Warp's own `.warp/.mcp.json` accepts several wrapper keys, or a flat map of server names; other keys of a flat map are
// told apart by having no `command` or `url`. Shared `.mcp.json` files use `mcpServers`; settings.toml has no servers.
function warpServers(path: string, object: Json): Json | undefined {
  if (basename(path) !== '.mcp.json') return undefined;
  if (basename(dirname(path)) !== '.warp') return serverMap(object, 'mcpServers');
  const wrapped =
    serverMap(object, 'mcpServers') ??
    serverMap(object, 'mcp_servers') ??
    serverMap(object, 'servers') ??
    nestedServerMap(object, 'mcp', 'servers');
  if (wrapped) return wrapped;
  const isServer = (value: unknown) => isObject(value) && (typeof value.command === 'string' || typeof value.url === 'string');
  return Object.fromEntries(Object.entries(object).filter(([, value]) => isServer(value)));
}

function mcpServersFor(id: string, path: string, object: Json): Json | undefined {
  if (id === 'warp') return warpServers(path, object);
  const topLevelKey: Record<string, string> = { goose: 'extensions', codex: 'mcp_servers', grok: 'mcp_servers', crush: 'mcp' };
  const key = topLevelKey[id];
  if (key) {
    const servers = serverMap(object, key);
    if (servers) return servers;
  }
  if (id === 'opencode') return nestedServerMap(object, 'mcp', 'servers');
  if (id === 'amp') return serverMap(object, 'amp.mcpServers');
  return serverMap(object, 'mcpServers');
}

export function parseConfig(id: string, path: string, object: Json, source: Evidence, sink: Sink, cwd: string): void {
  hookParsers[id]?.(object, source, sink, path);
  if (path.endsWith('plugin.json')) addPlugin(sink, source, pluginIdentifier(object.name), 'present');
  pluginParsers[id]?.(object, source, sink, path);
  if ((id === 'claude-code' || id === 'grok') && basename(path) === '.claude.json') {
    addClaudeJsonServers(id, object, source, sink, cwd);
    return;
  }
  const servers = mcpServersFor(id, path, object);
  if (servers) addMcpServers(sink, source, servers);
}
