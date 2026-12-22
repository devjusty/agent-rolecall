import { isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter } from './shared.js';
import type { Located } from './sink.js';

// Devin's user config dir (`$XDG_CONFIG_HOME/devin`, `~/.config/devin`, or `%APPDATA%\devin`), read by both Devin
// Desktop and the Devin CLI.
export function devinConfigDir(context: ScanContext): string {
  if (context.platform === 'win32' && context.env.APPDATA) return join(context.env.APPDATA, 'devin');
  const xdg = context.env.XDG_CONFIG_HOME;
  return join(xdg && isAbsolute(xdg) ? xdg : join(context.home, '.config'), 'devin');
}

// Project `.devin/` files and folders both Devin products read.
export function devinProjectShared(context: ScanContext): { config: Located[]; skills: Located[]; rules: Located[]; plain: Located[] } {
  const project = join(context.cwd, '.devin');
  return {
    config: ['mcp_config.json', 'mcp_config.local.json'].map(file => ({ path: join(project, file), scope: 'project' as const })),
    skills: [{ path: join(project, 'skills'), scope: 'project' }],
    rules: [{ path: join(project, 'rules'), scope: 'project' }],
    plain: [{ path: join(project, 'global_rules.md'), scope: 'project' }],
  };
}

// The VS Code-derived per-user data folder, new (Devin) and legacy (Windsurf) names.
function appDataDirs(context: ScanContext): string[] {
  const base =
    context.platform === 'darwin'
      ? join(context.home, 'Library', 'Application Support')
      : context.platform === 'win32'
        ? context.env.APPDATA
        : join(context.home, '.config');
  return base ? [join(base, 'Devin'), join(base, 'Windsurf')] : [];
}

// The Windsurf IDE, renamed Devin Desktop by Cognition on 2026-06-02 (Homebrew cask `devin-desktop`; `windsurf` is
// an alias). It keeps reading the legacy ~/.codeium/windsurf and .windsurf/ paths. The Devin CLI is devin.ts.
export const windsurfAdapter = agentAdapter('windsurf', 'Devin Desktop (formerly Windsurf)', context => {
  const codeium = join(context.home, '.codeium');
  const windsurf = join(codeium, 'windsurf');
  const shared = devinProjectShared(context);
  return {
    // Launchers live in ~/.codeium/windsurf/bin, usually not on PATH (`surf` is skipped: the name is too generic).
    executable: ['devin-desktop', 'windsurf'],
    executableDirs: [join(windsurf, 'bin')],
    config: [
      { path: join(windsurf, 'mcp_config.json'), scope: 'user' },
      { path: join(codeium, 'mcp_config.json'), scope: 'user' },
    ],
    plain: [
      { path: join(windsurf, 'memories', 'global_rules.md'), scope: 'user' },
      { path: join(context.cwd, '.windsurfrules'), scope: 'project' },
    ],
    rules: [{ path: join(context.cwd, '.windsurf', 'rules'), scope: 'project' }],
    skills: [
      { path: join(windsurf, 'skills'), scope: 'user' },
      { path: join(context.cwd, '.windsurf', 'skills'), scope: 'project' },
    ],
    // Workflows (no component kind yet), extensions and the app data folder: presence only.
    data: [
      { path: join(windsurf, 'global_workflows'), scope: 'user' },
      { path: join(context.cwd, '.windsurf', 'workflows'), scope: 'project' },
      { path: join(context.cwd, '.devin', 'workflows'), scope: 'project' },
      { path: join(context.home, '.devin', 'extensions'), scope: 'user' },
      { path: join(context.home, '.windsurf', 'extensions'), scope: 'user' },
      ...appDataDirs(context).map(path => ({ path, scope: 'user' as const })),
    ],
    shared: {
      config: [{ path: join(devinConfigDir(context), 'mcp_config.json'), scope: 'user' }, ...shared.config],
      plain: shared.plain,
      skills: shared.skills,
      rules: shared.rules,
    },
  };
});
