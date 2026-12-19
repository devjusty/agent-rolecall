import { join } from 'node:path';
import { agentAdapter } from './shared.js';

// No `executable`: bare `goose` is also the pressly/goose database-migration tool; the Homebrew formula `block-goose-cli` is unambiguous.
export const gooseAdapter = agentAdapter('goose', 'Goose', context => {
  const user = join(context.home, '.config', 'goose');
  const project = join(context.cwd, '.goose');
  const windowsUser = context.env.APPDATA ? join(context.env.APPDATA, 'Block', 'goose', 'config', 'config.yaml') : undefined;
  return {
    config: [
      { path: join(user, 'config.yaml'), scope: 'user' },
      ...(windowsUser ? [{ path: windowsUser, scope: 'user' as const }] : []),
    ],
    skills: [{ path: join(project, 'skills'), scope: 'project' }],
    rules: [
      { path: join(user, 'recipes'), scope: 'user' },
      { path: join(project, 'recipes'), scope: 'project' },
    ],
  };
});
