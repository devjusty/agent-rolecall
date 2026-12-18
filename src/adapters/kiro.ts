import { join } from 'node:path';
import { agentAdapter } from './shared.js';

// Kiro CLI/IDE. Checks `kiro-cli` only; the IDE launcher `kiro` is not probed.
export const kiroAdapter = agentAdapter('kiro', 'Kiro', context => {
  const roots = [
    [join(context.home, '.kiro'), 'user'],
    [join(context.cwd, '.kiro'), 'project'],
  ] as const;
  return {
    executable: 'kiro-cli',
    config: roots.flatMap(([root, scope]) => ['mcp.json', 'cli.json'].map(file => ({ path: join(root, 'settings', file), scope }))),
    skills: roots.map(([root, scope]) => ({ path: join(root, 'skills'), scope })),
    hooks: roots.map(([root, scope]) => ({ path: join(root, 'hooks'), scope })),
    rules: roots.map(([root, scope]) => ({ path: join(root, 'steering'), scope })),
  };
});
