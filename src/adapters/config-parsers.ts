import { basename } from 'node:path';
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
  'gemini-cli': (object, source, sink) => addHooks(object, source, sink, allowlist(geminiEvents)),
  antigravity: antigravityHooks,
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
export function parseConfig(id: string, path: string, object: Json, source: Evidence, sink: Sink): void {
  hookParsers[id]?.(object, source, sink, path);
  if (path.endsWith('plugin.json')) addPlugin(sink, source, pluginIdentifier(object.name), 'present');
  pluginParsers[id]?.(object, source, sink, path);
}
