import { join } from 'node:path';
import { claudeConfigDir } from './claude.js';
import { footprintAdapter } from './shared.js';

// affaan-m/ECC
export const eccAdapter = footprintAdapter('ecc', 'ECC', context => [
  [join(claudeConfigDir(context), 'ecc', 'install-state.json'), 'user', 'file'],
  [join(context.cwd, '.claude', 'ecc', 'install-state.json'), 'project', 'file'],
  [join(claudeConfigDir(context), 'rules', 'ecc'), 'user', 'directory'],
  [join(context.home, '.ecc'), 'user', 'directory'],
]);
