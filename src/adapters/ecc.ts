import { join } from 'node:path';
import { footprintAdapter } from './shared.js';

// affaan-m/ECC
export const eccAdapter = footprintAdapter('ecc', 'ECC', context => [
  [join(context.home, '.claude', 'ecc', 'install-state.json'), 'user', 'file'],
  [join(context.cwd, '.claude', 'ecc', 'install-state.json'), 'project', 'file'],
  [join(context.home, '.claude', 'rules', 'ecc'), 'user', 'directory'],
  [join(context.home, '.ecc'), 'user', 'directory'],
]);
