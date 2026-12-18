import { join } from 'node:path';
import { footprintAdapter, type Probe } from './shared.js';

// code-yeongyu/oh-my-openagent: unified omo.json[c] (a bare .omo/ dir is too weak a signal) plus legacy oh-my-openagent/oh-my-opencode config files.
export const omoAdapter = footprintAdapter('oh-my-openagent', 'Oh My OpenAgent', context => {
  const user = join(context.home, '.config', 'opencode');
  const project = join(context.cwd, '.opencode');
  const probes: Probe[] = [];
  for (const [dir, scope] of [
    [join(context.home, '.omo'), 'user'],
    [join(context.cwd, '.omo'), 'project'],
  ] as const) {
    for (const file of ['omo.json', 'omo.jsonc']) probes.push([join(dir, file), scope, 'file']);
  }
  for (const [dir, scope] of [
    [user, 'user'],
    [project, 'project'],
  ] as const) {
    for (const base of ['oh-my-openagent', 'oh-my-opencode']) {
      for (const ext of ['json', 'jsonc']) probes.push([join(dir, `${base}.${ext}`), scope, 'file']);
    }
  }
  return probes;
});
