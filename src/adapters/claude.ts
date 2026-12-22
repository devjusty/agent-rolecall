import { isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter } from './shared.js';

// Claude Code's user folder: `CLAUDE_CONFIG_DIR` (absolute only) moves settings, skills, plugins and `.claude.json`
// into that folder; otherwise ~/.claude, with `.claude.json` beside it in the home folder.
export function claudeConfigDir(context: ScanContext): string {
  const override = context.env.CLAUDE_CONFIG_DIR;
  return override && isAbsolute(override) ? override : join(context.home, '.claude');
}

function claudeJson(context: ScanContext): string {
  const override = context.env.CLAUDE_CONFIG_DIR;
  return override && isAbsolute(override) ? join(override, '.claude.json') : join(context.home, '.claude.json');
}

export const claudeAdapter = agentAdapter('claude-code', 'Claude Code', context => {
  const user = claudeConfigDir(context);
  return {
    executable: 'claude',
    config: [
      { path: claudeJson(context), scope: 'user' },
      { path: join(user, 'settings.json'), scope: 'user' },
      { path: join(context.cwd, '.claude', 'settings.json'), scope: 'project' },
      { path: join(context.cwd, '.claude', 'settings.local.json'), scope: 'project' },
    ],
    skills: [
      { path: join(user, 'skills'), scope: 'user' },
      { path: join(context.cwd, '.claude', 'skills'), scope: 'project' },
    ],
    // Project .mcp.json is Claude Code's format, but other clients read it too, so alone it shows no install.
    shared: { config: [{ path: join(context.cwd, '.mcp.json'), scope: 'project' }] },
  };
});
