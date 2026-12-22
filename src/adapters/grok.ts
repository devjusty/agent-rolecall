import { join } from 'node:path';
import { agentAdapter } from './shared.js';

export const grokAdapter = agentAdapter('grok', 'Grok Build', context => {
  const user = context.env.GROK_HOME || join(context.home, '.grok');
  const project = join(context.cwd, '.grok');
  return {
    executable: 'grok',
    config: [
      { path: join(user, 'config.toml'), scope: 'user' },
      { path: join(project, 'config.toml'), scope: 'project' },
    ],
    // Claude- and Cursor-compatible MCP files Grok Build also reads.
    shared: {
      config: [
        { path: join(context.home, '.claude.json'), scope: 'user' },
        { path: join(context.home, '.cursor', 'mcp.json'), scope: 'user' },
        { path: join(context.cwd, '.cursor', 'mcp.json'), scope: 'project' },
        { path: join(context.cwd, '.mcp.json'), scope: 'project' },
      ],
    },
    skills: [
      { path: join(user, 'skills'), scope: 'user' },
      { path: join(project, 'skills'), scope: 'project' },
    ],
    hooks: [
      { path: join(user, 'hooks'), scope: 'user' },
      { path: join(project, 'hooks'), scope: 'project' },
    ],
    plugins: [
      { path: join(user, 'plugins'), scope: 'user' },
      { path: join(project, 'plugins'), scope: 'project' },
    ],
  };
});
