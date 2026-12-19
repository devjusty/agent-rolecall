import { join } from 'node:path';
import { agentAdapter } from './shared.js';

export const cursorAdapter = agentAdapter('cursor', 'Cursor', context => ({
  executable: 'cursor',
  config: [
    { path: join(context.home, '.cursor', 'mcp.json'), scope: 'user' },
    { path: join(context.cwd, '.cursor', 'mcp.json'), scope: 'project' },
    { path: join(context.home, '.cursor', 'hooks.json'), scope: 'user' },
    { path: join(context.cwd, '.cursor', 'hooks.json'), scope: 'project' },
    { path: join(context.cwd, '.cursor-plugin', 'plugin.json'), scope: 'project' },
  ],
  skills: [
    { path: join(context.home, '.cursor', 'skills'), scope: 'user' },
    { path: join(context.cwd, '.cursor', 'skills'), scope: 'project' },
  ],
}));
