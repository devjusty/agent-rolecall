import { join, resolve } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter, workspaceDirs } from './shared.js';
import type { Located } from './sink.js';

// Codex's machine-wide folder, set up by an administrator: /etc/codex on macOS and Linux, %ProgramData%\OpenAI\Codex
// on Windows. It holds the system config.toml, hooks.json, the admin requirements.toml (legacy managed_config.toml) and admin skills.
function systemDir(context: ScanContext): string | undefined {
  if (context.platform !== 'win32') return '/etc/codex';
  return context.env.ProgramData ? join(context.env.ProgramData, 'OpenAI', 'Codex') : undefined;
}

export const codexAdapter = agentAdapter('codex', 'Codex', async context => {
  const user = context.env.CODEX_HOME || join(context.home, '.codex');
  const system = systemDir(context);
  // Codex reads project files at each level up to the repository root, but never its own home folder as a project's.
  const levels = await workspaceDirs(context);
  const projects = levels.map(dir => join(dir, '.codex')).filter(dir => dir !== resolve(user));
  const folders: Located[] = [
    { path: user, scope: 'user' },
    ...projects.map(path => ({ path, scope: 'project' as const })),
    ...(system ? [{ path: system, scope: 'system' as const }] : []),
  ];
  const inEach = (name: string): Located[] => folders.map(({ path, scope }) => ({ path: join(path, name), scope }));
  const instructions = ['AGENTS.md', 'AGENTS.override.md'];
  return {
    executable: 'codex',
    // Codex reads hooks from hooks.json and from the [hooks] table of config.toml in each folder.
    config: [
      ...['config.toml', 'hooks.json'].flatMap(inEach),
      ...(system ? ['requirements.toml', 'managed_config.toml'].map(file => ({ path: join(system, file), scope: 'system' as const })) : []),
    ],
    plain: instructions.map(name => ({ path: join(user, name), scope: 'user' })),
    skills: inEach('skills'),
    rules: inEach('rules'),
    shared: { plain: levels.flatMap(dir => instructions.map(name => ({ path: join(dir, name), scope: 'project' as const }))) },
  };
});
