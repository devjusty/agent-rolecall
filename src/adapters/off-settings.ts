import { basename } from 'node:path';
import type { Component } from '../model.js';
import type { Sink } from './sink.js';
import { applySkillRules } from './skills.js';

function serverIsOff(sink: Sink, { name, source }: Component): boolean {
  return !!sink.offServers?.some(off => off.name === name && (!off.file || off.file === basename(source.path)));
}

// Only an administrator's setting turns off an administrator's hooks.
function hookIsOff({ hooksOff }: Sink, { source }: Component): boolean {
  return !!hooksOff?.off && (hooksOff.scope === 'system' || source.scope !== 'system');
}

// Marks what the tool's settings turn off in another file or folder, once everything is scanned.
export function applyOffSettings(sink: Sink): void {
  applySkillRules(sink);
  for (const component of sink.components) {
    if (component.kind === 'plugin' && component.status === 'present' && sink.pluginStates?.get(component.name) === false)
      component.disabled = true;
    if (component.kind === 'mcp' && serverIsOff(sink, component)) component.disabled = true;
    if (component.kind === 'hook' && hookIsOff(sink, component)) component.disabled = true;
  }
}
