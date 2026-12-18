import { isAbsolute, join } from 'node:path';
import { agentAdapter } from './shared.js';

export const crushAdapter = agentAdapter('crush', 'Crush', context => {
  const configHome = context.env.XDG_CONFIG_HOME && isAbsolute(context.env.XDG_CONFIG_HOME)
    ? context.env.XDG_CONFIG_HOME : join(context.home, '.config');
  const user = join(configHome, 'crush');
  return {
    executable: 'crush',
    config: [
      { path: join(user, 'crush.json'), scope: 'user' },
      { path: join(context.cwd, '.crush.json'), scope: 'project' },
      { path: join(context.cwd, 'crush.json'), scope: 'project' },
    ],
    plain: [
      { path: join(user, 'crushrc'), scope: 'user' },
      { path: join(context.cwd, '.crushrc'), scope: 'project' },
      { path: join(context.cwd, 'crushrc'), scope: 'project' },
    ],
    skills: [
      { path: join(user, 'skills'), scope: 'user' },
      { path: join(context.cwd, '.crush', 'skills'), scope: 'project' },
    ],
    plugins: [
      { path: join(user, 'plugins'), scope: 'user' },
      { path: join(context.cwd, '.crush', 'plugins'), scope: 'project' },
    ],
  };
});
