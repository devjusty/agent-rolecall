import { basename, dirname, resolve } from 'node:path';
import type { Component, Evidence } from '../model.js';
import type { Sink, SkillRule } from './sink.js';

type Json = Record<string, unknown>;
type Parser = (object: Json, source: Evidence, sink: Sink, path: string, home: string) => void;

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

function addPlugin(sink: Sink, source: Evidence, name: string, status: 'present' | 'unverified', disabled = false): void {
  sink.components.push({ kind: 'plugin', name, source, status, ...(disabled && { disabled }) });
  sink.capabilities.add('plugins');
}

// The program a server's entry starts: `command` (a list in OpenCode) or Goose's `cmd`. A server with a URL starts none.
function serverCommand(server: Json): string | undefined {
  if (['url', 'serverUrl', 'httpUrl', 'uri'].some(key => typeof server[key] === 'string' && server[key])) return undefined;
  const command = server.command ?? server.cmd;
  const program = Array.isArray(command) ? (command[0] ?? '') : command;
  return typeof program === 'string' ? program : undefined;
}

// Whether a server's entry gives its program another PATH (`envs` in Goose, `environment` in OpenCode).
const setsPath = (server: Json): boolean =>
  [server.env, server.envs, server.environment].some(env => isObject(env) && Object.keys(env).some(key => key.toUpperCase() === 'PATH'));

// `isOff` tells whether a server's own entry turns it off, for tools whose rule for that is known.
export function addMcpServers(sink: Sink, source: Evidence, servers: Json, profile?: string, isOff?: (server: Json) => boolean): void {
  let found = false;
  for (const name of Object.keys(servers)) {
    const server = servers[name];
    if (!isObject(server)) continue;
    const component: Component = { kind: 'mcp', name, source, ...(profile && { profile }), ...(isOff?.(server) && { disabled: true }) };
    sink.components.push(component);
    const command = serverCommand(server);
    if (command !== undefined) sink.commands = [...(sink.commands ?? []), { server: component, command, ownPath: setsPath(server) }];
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
// Devin ignores any other key in its hook files.
const devinEvents = [
  'PreToolUse',
  'PostToolUse',
  'PermissionRequest',
  'UserPromptSubmit',
  'Stop',
  'PreCompact',
  'PostCompaction',
  'SessionStart',
  'SessionTitle',
  'SessionEnd',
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

// Grok Build reads hooks from its hook files and its own config files, but not from a project's config.toml.
function grokHooks(object: Json, source: Evidence, sink: Sink, path: string): void {
  const { hooks } = object;
  if (!isObject(hooks) || (source.scope === 'project' && basename(path) === 'config.toml')) return;
  addHooks(object, source, sink, key => (Array.isArray(hooks[key]) ? key : undefined));
}

// In `hooks.v1.json` the whole file is the hooks object; Devin's other files keep it under `hooks`.
function devinHooks(object: Json, source: Evidence, sink: Sink, path: string): void {
  addHooks(basename(path) === 'hooks.v1.json' ? { hooks: object } : object, source, sink, allowlist(devinEvents));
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
  grok: grokHooks,
  devin: devinHooks,
  windsurf: devinHooks,
  'gemini-cli': (object, source, sink) => addHooks(object, source, sink, allowlist(geminiEvents)),
  antigravity: antigravityHooks,
  'antigravity-ide': antigravityHooks,
  'antigravity-cli': antigravityHooks,
};

// Codex's `[plugins."name@marketplace"]` tables. `[plugins._default]` decides for plugins without their own `enabled`.
function codexPlugins(plugins: Json, source: Evidence, sink: Sink): void {
  const fallback = isObject(plugins._default) ? plugins._default.enabled : undefined;
  for (const [name, plugin] of Object.entries(plugins)) {
    if (name === '_default' || !isObject(plugin)) continue;
    addPlugin(sink, source, pluginIdentifier(name), 'unverified', (plugin.enabled ?? fallback) === false);
  }
}

// One `[[skills.config]]` entry. Codex ignores an entry with both selectors or neither.
function codexSkillRule(entry: unknown, folder: string, home: string): SkillRule | undefined {
  if (!isObject(entry) || typeof entry.enabled !== 'boolean') return undefined;
  const { name, path, enabled } = entry;
  if (typeof name === 'string' && path === undefined) return { name: name.trim(), enabled };
  if (typeof path !== 'string' || name !== undefined) return undefined;
  return {
    path: resolve(
      folder,
      path.replace(/^~(?=[\\/])/, () => home),
    ),
    enabled,
  };
}

// The plugin an OpenCode list entry adds: V1 `plugin` holds string | [name, options], V2 `plugins` holds
// string | { package, options }. `-name` removes a plugin another entry or file adds, so it names none.
function opencodePluginSpec(entry: unknown): string | undefined {
  if (Array.isArray(entry)) return opencodePluginSpec(entry[0]);
  if (isObject(entry)) return opencodePluginSpec(entry.package);
  return typeof entry === 'string' && !entry.startsWith('-') ? entry : undefined;
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter(item => typeof item === 'string') : []);

// What a Claude Code settings file turns off: skills by name, `.mcp.json` servers by name, and all hooks. Settings
// files are read from lowest to highest precedence, so for a skill and for hooks the last one decides.
function claudeOffSettings(object: Json, source: Evidence, sink: Sink): void {
  const skills = isObject(object.skillOverrides) ? Object.entries(object.skillOverrides) : [];
  sink.skillRules = [...(sink.skillRules ?? []), ...skills.map(([name, value]) => ({ name, enabled: value !== 'off' }))];
  const servers = strings(object.disabledMcpjsonServers).map(name => ({ name, file: '.mcp.json' }));
  sink.offServers = [...(sink.offServers ?? []), ...servers];
  if (typeof object.disableAllHooks === 'boolean') sink.hooksOff = { off: object.disableAllHooks, scope: source.scope };
}

// Claude Code's `enabledPlugins`. A plugin synced from claude.ai has the key `<name>@synced` (seen on a real install,
// undocumented); it is listed from its own manifest, so its entry only sets whether it is on.
function claudePlugins(plugins: Json, source: Evidence, sink: Sink): void {
  for (const [name, enabled] of Object.entries(plugins)) {
    if (typeof enabled !== 'boolean') continue;
    if (name.endsWith('@synced')) {
      sink.pluginStates ??= new Map();
      sink.pluginStates.set(name.slice(0, -'@synced'.length), enabled);
    } else addPlugin(sink, source, pluginIdentifier(name), 'unverified', !enabled);
  }
}

// What a Grok Build config file turns on or off. A project's file sets only plugins. A plugin is listed by name or as
// `<scope>/<hash>/<name>`. A server that requirements.toml turns off is off in every file.
function grokOffSettings(object: Json, source: Evidence, sink: Sink, path: string): void {
  if (!path.endsWith('.toml')) return;
  const plugins = serverMap(object, 'plugins') ?? {};
  const entries = (list: unknown, enabled: boolean) =>
    strings(list).map(id => ({ name: pluginIdentifier(id.slice(id.lastIndexOf('/') + 1)), enabled, source }));
  sink.pluginLists = [...(sink.pluginLists ?? []), ...entries(plugins.enabled, true), ...entries(plugins.disabled, false)];
  if (source.scope === 'project') return;
  const skills = strings(serverMap(object, 'skills')?.disabled).map(name => ({ name, enabled: false }));
  sink.skillRules = [...(sink.skillRules ?? []), ...skills];
  const servers = serverMap(object, 'mcp_servers') ?? {};
  const pinned = basename(path) === 'requirements.toml' ? Object.keys(servers).filter(name => isTurnedOff(servers[name])) : [];
  sink.offServers = [...(sink.offServers ?? []), ...[...strings(object.disabled_mcp_servers), ...pinned].map(name => ({ name }))];
}

const isTurnedOff = (server: unknown): boolean => isObject(server) && server.enabled === false;

// How a server's own entry turns it off, for the tools whose rule is known. OpenCode's two forms have their own parser.
const isDisabled = (server: Json): boolean => server.disabled === true;
const serverOffRules: Record<string, (server: Json) => boolean> = {
  codex: isTurnedOff,
  grok: isTurnedOff,
  goose: isTurnedOff,
  devin: isDisabled,
  windsurf: isDisabled,
  crush: isDisabled,
  kiro: isDisabled,
  cline: isDisabled,
  antigravity: isDisabled,
  'antigravity-ide': isDisabled,
  'antigravity-cli': isDisabled,
};

const pluginParsers: Record<string, Parser> = {
  codex: (object, source, sink, path, home) => {
    if (basename(path) !== 'config.toml') return;
    if (isObject(object.plugins)) codexPlugins(object.plugins, source, sink);
    // Codex reads skill rules only from the user configuration.
    if (source.scope !== 'user' || !isObject(object.skills) || !Array.isArray(object.skills.config)) return;
    sink.skillRules = object.skills.config.flatMap(entry => codexSkillRule(entry, dirname(path), home) ?? []);
  },
  'claude-code': (object, source, sink) => {
    claudeOffSettings(object, source, sink);
    if (isObject(object.enabledPlugins)) claudePlugins(object.enabledPlugins, source, sink);
  },
  grok: grokOffSettings,
  'gemini-cli': (object, _source, sink) => {
    const excluded = strings(serverMap(object, 'mcp')?.excluded).map(name => ({ name }));
    sink.offServers = [...(sink.offServers ?? []), ...excluded];
  },
  opencode: (object, source, sink) => {
    for (const list of [object.plugin, object.plugins]) {
      if (!Array.isArray(list)) continue;
      sink.capabilities.add('plugins');
      for (const entry of list) {
        const spec = opencodePluginSpec(entry);
        if (spec) addPlugin(sink, source, pluginIdentifier(spec), 'unverified');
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

function projectEntry(object: Json, folder: string): Json {
  return serverMap(serverMap(object, 'projects') ?? {}, folder) ?? {};
}

// `~/.claude.json`: local-scope servers sit under the current project's entry (reported as project scope), and
// Claude Code's user-scope servers (`claude mcp add --scope user`) under the top-level `mcpServers` key.
// Grok Build reads the file for Claude compatibility; only the current-project entry is documented for it.
function addClaudeJsonServers(id: string, object: Json, source: Evidence, sink: Sink, cwd: string): void {
  const project = projectEntry(object, sink.projectRoot ?? cwd);
  const local = serverMap(project, 'mcpServers');
  if (local) addMcpServers(sink, { ...source, scope: 'project' }, local);
  if (id !== 'claude-code') return;
  const user = serverMap(object, 'mcpServers');
  if (user) addMcpServers(sink, source, user);
  // Servers turned off for this project in Claude Code's `/mcp` panel.
  sink.offServers = [...(sink.offServers ?? []), ...strings(project.disabledMcpServers).map(name => ({ name }))];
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

// OpenCode V2 keeps servers under `mcp.servers` and turns one off with `disabled: true`. V1 puts them directly under
// `mcp`, told apart from V2's other keys by their `type`, and turns one off with `enabled: false`. V2 reads both.
function addOpencodeServers(object: Json, source: Evidence, sink: Sink): void {
  const mcp = serverMap(object, 'mcp') ?? {};
  const isV1 = (value: unknown) => isObject(value) && (value.type === 'local' || value.type === 'remote');
  const current = isV1(mcp.servers) ? {} : (serverMap(mcp, 'servers') ?? {});
  const legacy = Object.fromEntries(Object.entries(mcp).filter(([name, value]) => isV1(value) && !Object.hasOwn(current, name)));
  addMcpServers(sink, source, current, undefined, server => server.disabled === true);
  addMcpServers(sink, source, legacy, undefined, server => server.enabled === false);
}

function mcpServersFor(id: string, path: string, object: Json): Json | undefined {
  if (id === 'warp') return warpServers(path, object);
  const topLevelKey: Record<string, string> = { goose: 'extensions', codex: 'mcp_servers', grok: 'mcp_servers', crush: 'mcp' };
  const key = topLevelKey[id];
  if (key) {
    const servers = serverMap(object, key);
    if (servers) return servers;
  }
  if (id === 'amp') return serverMap(object, 'amp.mcpServers');
  return serverMap(object, 'mcpServers');
}

export function parseConfig(
  id: string,
  path: string,
  object: Json,
  source: Evidence,
  sink: Sink,
  { cwd, home }: { cwd: string; home: string },
): void {
  hookParsers[id]?.(object, source, sink, path, home);
  // Manifests are in `.claude-plugin/` or `.cursor-plugin/`; a hook file can have the same name.
  if (basename(path) === 'plugin.json' && dirname(path).endsWith('-plugin'))
    addPlugin(sink, source, pluginIdentifier(object.name), 'present');
  pluginParsers[id]?.(object, source, sink, path, home);
  if ((id === 'claude-code' || id === 'grok') && basename(path) === '.claude.json') {
    addClaudeJsonServers(id, object, source, sink, cwd);
    return;
  }
  if (id === 'opencode') {
    addOpencodeServers(object, source, sink);
    return;
  }
  // Servers an administrator provides, read only from the managed settings.
  const managed = id === 'claude-code' && source.scope === 'system' ? serverMap(object, 'managedMcpServers') : undefined;
  if (managed) addMcpServers(sink, source, managed);
  const servers = mcpServersFor(id, path, object);
  if (servers) addMcpServers(sink, source, servers, undefined, serverOffRules[id]);
}
