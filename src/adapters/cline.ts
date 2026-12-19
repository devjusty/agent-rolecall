import { join } from 'node:path';
import { agentAdapter } from './shared.js';

export const clineAdapter = agentAdapter('cline', 'Cline', context => ({
  config: [
    ...(context.env.CLINE_MCP_SETTINGS_PATH ? [{ path: context.env.CLINE_MCP_SETTINGS_PATH, scope: 'user' as const }] : []),
    { path: join(context.home, '.cline', 'settings.json'), scope: 'user' },
    { path: join(context.cwd, '.cline', 'settings.json'), scope: 'project' },
    { path: join(context.home, '.cline', 'data', 'settings', 'cline_mcp_settings.json'), scope: 'user' },
  ],
  plain: [{ path: join(context.cwd, '.clinerules'), scope: 'project' }],
  skills: [
    { path: join(context.home, '.cline', 'skills'), scope: 'user' },
    { path: join(context.cwd, '.cline', 'skills'), scope: 'project' },
  ],
  hooks: [
    { path: join(context.home, '.cline', 'hooks'), scope: 'user' },
    { path: join(context.cwd, '.cline', 'hooks'), scope: 'project' },
  ],
  plugins: [
    { path: join(context.home, '.cline', 'plugins'), scope: 'user' },
    { path: join(context.cwd, '.cline', 'plugins'), scope: 'project' },
  ],
}));
