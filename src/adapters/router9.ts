import { join } from 'node:path';
import { footprintAdapter } from './shared.js';

// decolua/9router: local AI proxy; keeps its state under ~/.9router (the DATA_DIR override is not followed).
export const router9Adapter = footprintAdapter('9router', '9Router', context => [
  [join(context.home, '.9router'), 'user', 'directory'],
]);
