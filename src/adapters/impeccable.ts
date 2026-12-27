import { join } from 'node:path';
import { footprintAdapter, type Probe } from './shared.js';
import { absolute, skillProbes } from './skill-folders.js';

// pbakaus/impeccable: a design skill plus the npm CLI that installs it, usually run through npx. ~/.impeccable
// ($IMPECCABLE_HOME) holds its downloaded engine.
export const impeccableAdapter = footprintAdapter('impeccable', 'Impeccable', context => {
  const { cwd, env, home } = context;
  // The rest of a project .impeccable/ is mostly screenshots, caches and runtime state. In the home folder it is the user's.
  const project: Probe[] = cwd === home ? [] : [[join(cwd, '.impeccable', 'config.json'), 'project', 'file']];
  return [
    [absolute(env.IMPECCABLE_HOME)[0] ?? join(home, '.impeccable'), 'user', 'directory'],
    ...skillProbes(context, 'impeccable'),
    ...project,
  ];
});
