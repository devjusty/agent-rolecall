import { join } from 'node:path';
import { footprintAdapter } from './shared.js';

// LM Studio: ~/.lmstudio (models, bin/lms, config); ~/.cache/lm-studio is the pre-0.3 location.
export const lmstudioAdapter = footprintAdapter('lm-studio', 'LM Studio', context => [
  [join(context.home, '.lmstudio'), 'user', 'directory'],
  [join(context.home, '.cache', 'lm-studio'), 'user', 'directory'],
]);
