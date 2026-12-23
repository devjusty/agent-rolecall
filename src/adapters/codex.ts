import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter } from './shared.js';

// Codex's machine-wide folder, set up by an administrator: /etc/codex on macOS and Linux, %ProgramData%\OpenAI\Codex
// on Windows. It holds the system config.toml, hooks.json, the admin requirements.toml (legacy managed_config.toml) and admin skills.
function systemDir(context: ScanContext): string | undefined {
  if (context.platform !== 'win32') return '/etc/codex';
  return context.env.ProgramData ? join(context.env.ProgramData, 'OpenAI', 'Codex') : undefined;
}

export const codexAdapter = agentAdapter('codex', 'Codex', context => {
  const user = context.env.CODEX_HOME || join(context.home, '.codex');
  const project = join(context.cwd, '.codex');
  const system = systemDir(context);
  const systemFiles = system
    ? ['config.toml', 'hooks.json', 'requirements.toml', 'managed_config.toml'].map(file => ({
        path: join(system, file),
        scope: 'system' as const,
      }))
    : [];
  return {
    executable: 'codex',
    // Codex reads hooks from hooks.json and from the [hooks] table of config.toml in each folder.
    config: [
      ...['config.toml', 'hooks.json'].flatMap(file => [
        { path: join(user, file), scope: 'user' as const },
        { path: join(project, file), scope: 'project' as const },
      ]),
      ...systemFiles,
    ],
    skills: [
      { path: join(user, 'skills'), scope: 'user' },
      { path: join(project, 'skills'), scope: 'project' },
      ...(system ? [{ path: join(system, 'skills'), scope: 'system' as const }] : []),
    ],
  };
});
