import { isAbsolute, join } from 'node:path';
import { agentAdapter } from './shared.js';

export const adapter = agentAdapter('fx', 'fx', context => {
  const profile = context.env.FX_HOME && isAbsolute(context.env.FX_HOME)
    ? context.env.FX_HOME : join(context.home, '.fx');
  return {
    executable: 'fx',
    config: [
      { path: join(profile, 'settings.json'), scope: 'user' },
      { path: join(profile, 'mcp.json'), scope: 'user' },
      { path: join(context.cwd, '.fx.json'), scope: 'project' },
      { path: join(context.cwd, '.mcp.json'), scope: 'project' },
    ],
    plain: [
      { path: join(profile, 'AGENTS.md'), scope: 'user' },
      { path: join(context.cwd, 'AGENTS.md'), scope: 'project' },
    ],
    skills: [
      { path: join(profile, 'skills'), scope: 'user' },
      { path: join(context.home, '.agents', 'skills'), scope: 'user' },
      { path: join(context.cwd, '.fx', 'skills'), scope: 'project' },
      { path: join(context.cwd, '.agents', 'skills'), scope: 'project' },
    ],
  };
});
