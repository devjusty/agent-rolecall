import { join } from 'node:path';
import { agentAdapter } from './shared.js';

export const claudeAdapter = agentAdapter('claude-code', 'Claude Code', context => ({
  executable: 'claude',
  config: [
    { path: join(context.home, '.claude.json'), scope: 'user' },
    { path: join(context.home, '.claude', 'settings.json'), scope: 'user' },
    { path: join(context.cwd, '.claude', 'settings.json'), scope: 'project' },
    { path: join(context.cwd, '.claude', 'settings.local.json'), scope: 'project' },
  ],
  skills: [
    { path: join(context.home, '.claude', 'skills'), scope: 'user' },
    { path: join(context.cwd, '.claude', 'skills'), scope: 'project' },
  ],
  // Project .mcp.json is Claude Code's format, but other clients read it too, so alone it shows no install.
  shared: { config: [{ path: join(context.cwd, '.mcp.json'), scope: 'project' }] },
}));
