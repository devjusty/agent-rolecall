import { isAbsolute, join } from 'node:path';
import { footprintAdapter } from './shared.js';

// coleam00/Archon: workflow engine; state in $ARCHON_HOME (default ~/.archon), project workflows in .archon/.
export const archonAdapter = footprintAdapter('archon', 'Archon', context => [
  [
    context.env.ARCHON_HOME && isAbsolute(context.env.ARCHON_HOME) ? context.env.ARCHON_HOME : join(context.home, '.archon'),
    'user',
    'directory',
  ],
  [join(context.cwd, '.archon'), 'project', 'directory'],
]);
