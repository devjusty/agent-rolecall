import { isAbsolute, join } from 'node:path';
import { footprintAdapter } from './shared.js';

// gastownhall/beads (`bd`): per-project issue tracker; database lives in .beads/ (or an absolute $BEADS_DIR).
export const beadsAdapter = footprintAdapter('beads', 'Beads', context => [
  [
    context.env.BEADS_DIR && isAbsolute(context.env.BEADS_DIR) ? context.env.BEADS_DIR : join(context.cwd, '.beads'),
    'project',
    'directory',
  ],
]);
