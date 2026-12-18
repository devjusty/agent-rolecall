import { isAbsolute, join, resolve } from 'node:path';
import { agentAdapter } from './shared.js';

export const geminiAdapter = agentAdapter('gemini-cli', 'Gemini CLI', context => {
  const userHome = context.env.GEMINI_CLI_HOME && isAbsolute(context.env.GEMINI_CLI_HOME)
    ? context.env.GEMINI_CLI_HOME : context.home;
  const user = join(userHome, '.gemini');
  const project = join(context.cwd, '.gemini');
  const includeProject = resolve(userHome) === resolve(context.home) || resolve(project) !== resolve(join(context.home, '.gemini'));
  return {
    executable: 'gemini',
    config: [
      { path: join(user, 'settings.json'), scope: 'user' },
      ...(includeProject ? [{ path: join(project, 'settings.json'), scope: 'project' as const }] : []),
    ],
    plain: [
      { path: join(user, 'GEMINI.md'), scope: 'user' },
      ...(includeProject ? [{ path: join(context.cwd, 'GEMINI.md'), scope: 'project' as const }] : []),
    ],
    skills: [
      { path: join(user, 'skills'), scope: 'user' },
      ...(includeProject ? [{ path: join(project, 'skills'), scope: 'project' as const }] : []),
    ],
    hooks: [
      { path: join(user, 'hooks'), scope: 'user' },
      ...(includeProject ? [{ path: join(project, 'hooks'), scope: 'project' as const }] : []),
    ],
    plugins: [
      { path: join(user, 'extensions'), scope: 'user' },
    ],
  };
});
