import { join } from 'node:path';
import { agentAdapter } from './shared.js';

export const devinAdapter = agentAdapter('devin', 'Devin', context => ({
  executable: 'devin',
  config: [
    { path: join(context.home, '.config', 'devin', 'mcp_config.json'), scope: 'user' },
    { path: join(context.home, '.config', 'devin', 'config.json'), scope: 'user' },
    ...(context.env.APPDATA ? [{ path: join(context.env.APPDATA, 'devin', 'mcp_config.json'), scope: 'user' as const }] : []),
    ...['config.json', 'config.local.json', 'mcp_config.json', 'mcp_config.local.json', 'hooks.v1.json'].map(file => ({
      path: join(context.cwd, '.devin', file),
      scope: 'project' as const,
    })),
  ],
  skills: [{ path: join(context.cwd, '.devin', 'skills'), scope: 'project' }],
}));
