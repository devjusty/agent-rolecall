import { join } from 'node:path';
import { footprintAdapter, nearestConfig, workspaceDirs } from './shared.js';
import { absolute, skillProbes } from './skill-folders.js';

// pbakaus/impeccable: a design skill plus the npm CLI that installs it, usually run through npx. ~/.impeccable
// ($IMPECCABLE_HOME) holds its downloaded engine.
export const impeccableAdapter = footprintAdapter('impeccable', 'Impeccable', async context => {
  const { env, home } = context;
  // It uses the nearest config up to the repository root, but never the home folder's. The rest of a project .impeccable/
  // is mostly screenshots, caches and runtime state.
  const dirs = (await workspaceDirs(context)).filter(dir => dir !== home);
  const project = await nearestConfig(context, dirs, [join('.impeccable', 'config.json'), join('.impeccable', 'config.local.json')]);
  return [
    [absolute(env.IMPECCABLE_HOME)[0] ?? join(home, '.impeccable'), 'user', 'directory'],
    ...skillProbes(context, 'impeccable'),
    ...project,
  ];
});
