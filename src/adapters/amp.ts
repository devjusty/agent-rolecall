import { join } from 'node:path';
import { agentAdapter } from './shared.js';

// Amp. Shared skill roots (~/.config/agents, ~/.agents, .agents, ~/.claude) are not claimed.
export const ampAdapter = agentAdapter('amp', 'Amp', context => {
  const user = join(context.home, '.config', 'amp');
  const project = join(context.cwd, '.amp');
  return {
    executable: 'amp',
    config: [user, project].flatMap((root, index) =>
      ['settings.json', 'settings.jsonc'].map(file => ({
        path: join(root, file),
        scope: index === 0 ? ('user' as const) : ('project' as const),
      })),
    ),
    skills: [{ path: join(user, 'skills'), scope: 'user' }],
    plugins: [
      { path: join(user, 'plugins'), scope: 'user' },
      { path: join(project, 'plugins'), scope: 'project' },
    ],
  };
});
