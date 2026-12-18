import { join } from 'node:path';
import { footprintAdapter, type Probe } from './shared.js';

// open-gsd/gsd-core: installer writes gsd-file-manifest.json into each runtime's config dir.
// A bare project .planning/ is skipped (a cloned repo can ship it).
const userRoots = [['.claude'], ['.codex'], ['.config', 'opencode'], ['.opencode'], ['.config', 'kilo'], ['.kilo'], ['.copilot']];
const projectRoots = ['.claude', '.codex', '.opencode'];

export const gsdAdapter = footprintAdapter('gsd-core', 'GSD Core', context => {
  const probes: Probe[] = userRoots.map(parts => [join(context.home, ...parts, 'gsd-file-manifest.json'), 'user', 'file']);
  for (const root of projectRoots) probes.push([join(context.cwd, root, 'gsd-file-manifest.json'), 'project', 'file']);
  return probes;
});
