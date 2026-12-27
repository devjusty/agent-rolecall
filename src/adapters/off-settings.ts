import { basename } from 'node:path';
import type { Component, Evidence } from '../model.js';
import type { Sink } from './sink.js';
import { applySkillRules } from './skills.js';

function serverIsOff(sink: Sink, { name, source }: Component): boolean {
  return !!sink.offServers?.some(off => off.name === name && (!off.file || off.file === basename(source.path)));
}

// Only an administrator's setting turns off an administrator's hooks.
function hookIsOff({ hooksOff }: Sink, { source }: Component): boolean {
  return !!hooksOff?.off && (hooksOff.scope === 'system' || source.scope !== 'system');
}

// Applies `pluginLists`: a plugin is on only when a list enables it and none disables it, and a project's list turns on
// only the project's own plugins. An enabled plugin without a folder here is listed from the setting that names it.
function applyPluginLists({ components, pluginLists }: Sink): void {
  if (!pluginLists) return;
  const isOn = (name: string, scope: Evidence['scope']): boolean => {
    const entries = pluginLists.filter(entry => entry.name === name);
    return entries.every(entry => entry.enabled) && entries.some(entry => entry.source.scope !== 'project' || scope === 'project');
  };
  const plugins = components.filter(component => component.kind === 'plugin');
  for (const plugin of plugins) if (!isOn(plugin.name, plugin.source.scope)) plugin.disabled = true;
  const listed = new Set(plugins.map(plugin => plugin.name));
  for (const { name, enabled, source } of pluginLists) {
    if (!enabled || source.scope === 'project' || listed.has(name)) continue;
    listed.add(name);
    components.push({ kind: 'plugin', name, source, status: 'unverified', ...(!isOn(name, source.scope) && { disabled: true }) });
  }
}

// Marks what the tool's settings turn off in another file or folder, once everything is scanned.
export function applyOffSettings(sink: Sink): void {
  applySkillRules(sink);
  applyPluginLists(sink);
  for (const component of sink.components) {
    if (component.kind === 'plugin' && component.status === 'present' && sink.pluginStates?.get(component.name) === false)
      component.disabled = true;
    if (component.kind === 'mcp' && serverIsOff(sink, component)) component.disabled = true;
    if (component.kind === 'hook' && hookIsOff(sink, component)) component.disabled = true;
  }
}
