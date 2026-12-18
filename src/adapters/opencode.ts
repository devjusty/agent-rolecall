import { join } from 'node:path';
import { agentAdapter } from './shared.js';

export const adapter = agentAdapter('opencode', 'OpenCode', context => {
  const user = join(context.home, '.config', 'opencode');
  const project = join(context.cwd, '.opencode');
  return {
    executable: 'opencode',
    config: [
      ...[user, context.cwd, project].flatMap((root, i) => ['opencode.json', 'opencode.jsonc'].map(file => ({
        path: join(root, file), scope: i === 0 ? 'user' as const : 'project' as const,
      }))),
    ],
    skills: [{ path: join(user, 'skills'), scope: 'user' }, { path: join(project, 'skills'), scope: 'project' }],
    plugins: [{ path: join(user, 'plugins'), scope: 'user' }, { path: join(project, 'plugins'), scope: 'project' }],
  };
});
