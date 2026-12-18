import { isAbsolute, join, resolve } from 'node:path';
import { agentAdapter } from './shared.js';

export const adapter = agentAdapter('fx', 'fx', context => {
  const profile = context.env.FX_HOME && isAbsolute(context.env.FX_HOME)
    ? context.env.FX_HOME : join(context.home, '.fx');
  const projectSkills = join(context.cwd, '.fx', 'skills');
  const defaultProfileSkills = join(context.home, '.fx', 'skills');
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
      ...(resolve(profile) !== resolve(join(context.home, '.fx')) &&
        resolve(projectSkills) === resolve(defaultProfileSkills)
        ? [] : [{ path: projectSkills, scope: 'project' as const }]),
      { path: join(context.cwd, '.agents', 'skills'), scope: 'project' },
    ],
  };
});
