import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter, workspaceDirs } from './shared.js';
import type { Located } from './sink.js';

// The hooks file an administrator sets for every user.
function systemHooks({ env, platform }: ScanContext): Located[] {
  const folder: Partial<Record<NodeJS.Platform, string | undefined>> = {
    darwin: '/Library/Application Support/Cursor',
    win32: env.ProgramData && join(env.ProgramData, 'Cursor'),
  };
  const system = platform in folder ? folder[platform] : '/etc/cursor';
  return system ? [{ path: join(system, 'hooks.json'), scope: 'system' }] : [];
}

// The Cursor desktop app, renamed Grok Build on 2026-11-30 (Homebrew cask `grok-build-app`; launchers `cursor` and
// `grok-build`). `~/.cursor` keeps its name. The terminal agent (`cursor-agent`) is a separate entry: cursor-agent.ts.
export const cursorAdapter = agentAdapter('cursor', 'Grok Build (formerly Cursor)', async context => {
  const user = join(context.home, '.cursor');
  const levels = await workspaceDirs(context);
  const project = (...parts: string[]): Located[] => levels.map(dir => ({ path: join(dir, ...parts), scope: 'project' as const }));
  const inEach = (name: string): Located[] => [
    { path: join(user, name), scope: 'user' },
    ...project('.cursor', name).filter(item => item.path !== join(user, name)),
  ];
  return {
    executable: ['cursor', 'grok-build'],
    // The terminal agent's installer puts a `cursor` shim here that runs `agent` when no desktop app exists.
    skipExecutables: [join(context.home, '.local', 'bin', 'cursor')],
    config: [...inEach('mcp.json'), ...inEach('hooks.json'), ...systemHooks(context), ...project('.cursor-plugin', 'plugin.json')],
    // The older single-file form of project rules.
    plain: project('.cursorrules'),
    skills: inEach('skills'),
    // `.mdc` files, listed by file name.
    rules: inEach('rules'),
    // Local plugins load without an install step. Marketplace downloads in plugins/cache are not listed: whether one
    // is enabled is not recorded on disk.
    plugins: [{ path: join(user, 'plugins', 'local'), scope: 'user' }],
    // Subagent folders (no component kind for subagents yet, so presence only), and state folders the renamed
    // desktop app keeps under ~/.grok (not the Grok Build CLI's files).
    data: [
      ...inEach('agents'),
      { path: join(context.home, '.grok', 'build-desktop'), scope: 'user' },
      { path: join(context.home, '.grok', 'agent-host-daemon'), scope: 'user' },
    ],
    shared: { plain: [...project('AGENTS.md'), ...project('CLAUDE.md')] },
  };
});
