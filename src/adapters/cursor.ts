import { join } from 'node:path';
import { agentAdapter } from './shared.js';

// The Cursor desktop app, renamed Grok Build on 2026-11-30 (Homebrew cask `grok-build-app`; launchers `cursor` and
// `grok-build`). `~/.cursor` keeps its name. The terminal agent (`cursor-agent`) is a separate entry: cursor-agent.ts.
export const cursorAdapter = agentAdapter('cursor', 'Grok Build (formerly Cursor)', context => ({
  executable: ['cursor', 'grok-build'],
  // The terminal agent's installer puts a `cursor` shim here that runs `agent` when no desktop app exists.
  skipExecutables: [join(context.home, '.local', 'bin', 'cursor')],
  config: [
    { path: join(context.home, '.cursor', 'mcp.json'), scope: 'user' },
    { path: join(context.cwd, '.cursor', 'mcp.json'), scope: 'project' },
    { path: join(context.home, '.cursor', 'hooks.json'), scope: 'user' },
    { path: join(context.cwd, '.cursor', 'hooks.json'), scope: 'project' },
    { path: join(context.cwd, '.cursor-plugin', 'plugin.json'), scope: 'project' },
  ],
  skills: [
    { path: join(context.home, '.cursor', 'skills'), scope: 'user' },
    { path: join(context.cwd, '.cursor', 'skills'), scope: 'project' },
  ],
  // Project rules (`.mdc` files; listed by file name).
  rules: [{ path: join(context.cwd, '.cursor', 'rules'), scope: 'project' }],
  // Local plugins load without an install step. Marketplace downloads in plugins/cache are not listed: whether one
  // is enabled is not recorded on disk.
  plugins: [{ path: join(context.home, '.cursor', 'plugins', 'local'), scope: 'user' }],
  // Subagent folders (no component kind for subagents yet, so presence only), and state folders the renamed
  // desktop app keeps under ~/.grok (not the Grok Build CLI's files).
  data: [
    { path: join(context.home, '.cursor', 'agents'), scope: 'user' },
    { path: join(context.cwd, '.cursor', 'agents'), scope: 'project' },
    { path: join(context.home, '.grok', 'build-desktop'), scope: 'user' },
    { path: join(context.home, '.grok', 'agent-host-daemon'), scope: 'user' },
  ],
}));
