import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter } from './shared.js';

// Codex's machine-wide folder, set up by an administrator: /etc/codex on macOS and Linux, %ProgramData%\OpenAI\Codex
// on Windows. It holds the system config.toml, the admin requirements.toml (legacy managed_config.toml) and admin skills.
function systemDir(context: ScanContext): string | undefined {
  if (context.platform !== 'win32') return '/etc/codex';
  return context.env.ProgramData ? join(context.env.ProgramData, 'OpenAI', 'Codex') : undefined;
}

export const codexAdapter = agentAdapter('codex', 'Codex', context => {
  const user = context.env.CODEX_HOME || join(context.home, '.codex');
  const project = join(context.cwd, '.codex');
  const system = systemDir(context);
  const systemFiles = system
    ? ['config.toml', 'requirements.toml', 'managed_config.toml'].map(file => ({ path: join(system, file), scope: 'system' as const }))
    : [];
  return {
    executable: 'codex',
    config: [{ path: join(user, 'config.toml'), scope: 'user' }, { path: join(project, 'config.toml'), scope: 'project' }, ...systemFiles],
    skills: [
      { path: join(user, 'skills'), scope: 'user' },
      { path: join(project, 'skills'), scope: 'project' },
      ...(system ? [{ path: join(system, 'skills'), scope: 'system' as const }] : []),
    ],
  };
});
