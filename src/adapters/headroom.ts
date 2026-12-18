import { join } from 'node:path';
import { footprintAdapter } from './shared.js';

// headroomlabs-ai/headroom: context-compression proxy; state lives under ~/.headroom (HEADROOM_WORKSPACE_DIR is not followed).
export const headroomAdapter = footprintAdapter('headroom', 'Headroom', context => [
  [join(context.home, '.headroom'), 'user', 'directory'],
]);
