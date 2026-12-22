import { join } from 'node:path';
import { antigravityShared, appSupport } from './antigravity.js';
import { agentAdapter } from './shared.js';

// The VS Code-based Antigravity IDE (cask `antigravity-ide`, Antigravity IDE.app; launchers `antigravity-ide`, `agy-ide`).
export const antigravityIdeAdapter = agentAdapter('antigravity-ide', 'Antigravity IDE', async context => ({
  executable: ['antigravity-ide', 'agy-ide'],
  config: [],
  data: [
    join(context.home, '.gemini', 'antigravity-ide'),
    join(context.home, '.antigravity-ide'),
    join(context.home, '.antigravity-ide-server'),
    ...appSupport(context, 'Antigravity IDE'),
  ].map(path => ({ path, scope: 'user' as const })),
  shared: await antigravityShared(context),
}));
