import { dirname, isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { footprintAdapter, type Probe } from './shared.js';

// code-yeongyu/oh-my-openagent (OmO). The omo home is $OMO_HOME (absolute only here) or ~/.omo: user omo.json[c],
// install.json (binary installs), binary-runtime/ and the legacy config.jsonc. Project .omo/omo.json[c] is read in every folder from
// the current one up to, not including, home (docs/reference/omo-json.md). A bare .omo/ dir is too weak a signal.
// The legacy OpenCode-plugin files oh-my-openagent/oh-my-opencode.json[c] are still evidence of an older install.
function projectDirs(context: ScanContext): string[] {
  const dirs: string[] = [];
  for (let dir = context.cwd; dir !== context.home && dirs.length < 32; dir = dirname(dir)) {
    dirs.push(dir);
    if (dirname(dir) === dir) break;
  }
  return dirs;
}

export const omoAdapter = footprintAdapter('oh-my-openagent', 'Oh My OpenAgent (OmO)', context => {
  const override = context.env.OMO_HOME;
  const home = override && isAbsolute(override) ? override : join(context.home, '.omo');
  const probes: Probe[] = ['omo.json', 'omo.jsonc', 'install.json', 'config.jsonc'].map(file => [join(home, file), 'user', 'file']);
  // A native binary run from outside PATH provisions its runtime here without writing install.json.
  probes.push([join(home, 'binary-runtime'), 'user', 'directory']);
  for (const dir of projectDirs(context)) {
    for (const file of ['omo.json', 'omo.jsonc']) probes.push([join(dir, '.omo', file), 'project', 'file']);
  }
  for (const [dir, scope] of [
    [join(context.home, '.config', 'opencode'), 'user'],
    [join(context.cwd, '.opencode'), 'project'],
  ] as const) {
    for (const base of ['oh-my-openagent', 'oh-my-opencode']) {
      for (const ext of ['json', 'jsonc']) probes.push([join(dir, `${base}.${ext}`), scope, 'file']);
    }
  }
  return probes;
});
