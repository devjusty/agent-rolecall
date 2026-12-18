import { join } from 'node:path';
import { agentAdapter } from './shared.js';

export const codexAdapter = agentAdapter('codex', 'Codex', context => {
  const user = context.env.CODEX_HOME || join(context.home, '.codex');
  const project = join(context.cwd, '.codex');
  return {
    executable: 'codex',
    config: [
      { path: join(user, 'config.toml'), scope: 'user' },
      { path: join(project, 'config.toml'), scope: 'project' },
    ],
    skills: [
      { path: join(user, 'skills'), scope: 'user' },
      { path: join(project, 'skills'), scope: 'project' },
    ],
  };
});
