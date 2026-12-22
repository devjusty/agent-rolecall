import { isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter, workspaceDirs } from './shared.js';
import type { Located } from './sink.js';

// Release channels; each keeps its own folder under ~/.codeium.
const CHANNELS = ['windsurf', 'windsurf-next', 'windsurf-insiders'];

// Devin's user config dir (`$XDG_CONFIG_HOME/devin`, `~/.config/devin`, or `%APPDATA%\devin`), read by both Devin
// Desktop and the Devin CLI.
export function devinConfigDir(context: ScanContext): string {
  if (context.platform === 'win32' && context.env.APPDATA) return join(context.env.APPDATA, 'devin');
  const xdg = context.env.XDG_CONFIG_HOME;
  return join(xdg && isAbsolute(xdg) ? xdg : join(context.home, '.config'), 'devin');
}

// The per-channel ~/.codeium folders: Devin Desktop's own, imported by the Devin CLI.
export function codeiumChannels(context: ScanContext): string[] {
  return CHANNELS.map(channel => join(context.home, '.codeium', channel));
}

// Files and folders both Devin products read in a project: `.devin/` MCP, skills, rules (at each level from the
// workspace root to the current directory) and AGENTS.md.
export async function devinProjectShared(context: ScanContext) {
  const project = join(context.cwd, '.devin');
  const levels = await workspaceDirs(context);
  return {
    config: ['mcp_config.json', 'mcp_config.local.json'].map(file => ({ path: join(project, file), scope: 'project' as const })),
    skills: [{ path: join(project, 'skills'), scope: 'project' as const }],
    rules: levels.map(dir => ({ path: join(dir, '.devin', 'rules'), scope: 'project' as const })),
    plain: [
      { path: join(project, 'global_rules.md'), scope: 'project' as const },
      { path: join(context.cwd, 'AGENTS.md'), scope: 'project' as const },
    ],
  };
}

// Admin-managed, per-machine folders (new `Devin` and legacy `Windsurf` names).
function systemDirs(context: ScanContext): string[] {
  const names = ['Devin', 'Windsurf'];
  if (context.platform === 'darwin') return names.map(name => join('/Library', 'Application Support', name));
  if (context.platform === 'win32') return context.env.ProgramData ? names.map(name => join(context.env.ProgramData as string, name)) : [];
  return names.map(name => join('/etc', name.toLowerCase()));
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

const at = (paths: string[], scope: Located['scope']): Located[] => paths.map(path => ({ path, scope }));

// The Windsurf IDE, renamed Devin Desktop by Cognition on 2026-06-02 (Homebrew cask `devin-desktop`; `windsurf` is
// an alias). It keeps reading the legacy ~/.codeium/<channel> and .windsurf/ paths. The Devin CLI is devin.ts.
export const windsurfAdapter = agentAdapter('windsurf', 'Devin Desktop (formerly Windsurf)', async context => {
  const channels = codeiumChannels(context);
  const system = systemDirs(context);
  const levels = await workspaceDirs(context);
  const shared = await devinProjectShared(context);
  return {
    // Launchers also live in ~/.codeium/<channel>/bin, usually not on PATH; `surf` is checked only there.
    executable: ['devin-desktop', 'windsurf'],
    executableDirs: channels.map(dir => ({ path: join(dir, 'bin'), names: ['devin-desktop', 'windsurf', 'surf'] })),
    config: at([...channels.map(dir => join(dir, 'mcp_config.json')), join(context.home, '.codeium', 'mcp_config.json')], 'user'),
    plain: [
      ...at(
        channels.map(dir => join(dir, 'memories', 'global_rules.md')),
        'user',
      ),
      ...at([join(context.cwd, '.windsurfrules')], 'project'),
    ],
    rules: [
      ...at(
        levels.map(dir => join(dir, '.windsurf', 'rules')),
        'project',
      ),
      ...at(
        system.map(dir => join(dir, 'rules')),
        'system',
      ),
    ],
    skills: [
      ...at(
        channels.map(dir => join(dir, 'skills')),
        'user',
      ),
      ...at([join(context.cwd, '.windsurf', 'skills')], 'project'),
      ...at(
        system.map(dir => join(dir, 'skills')),
        'system',
      ),
    ],
    // Workflows (no component kind yet), extensions and the app data folder: presence only.
    data: [
      ...at(
        channels.map(dir => join(dir, 'global_workflows')),
        'user',
      ),
      ...at([join(context.cwd, '.windsurf', 'workflows'), join(context.cwd, '.devin', 'workflows')], 'project'),
      ...at(
        system.map(dir => join(dir, 'workflows')),
        'system',
      ),
      ...at([join(context.home, '.devin', 'extensions'), join(context.home, '.windsurf', 'extensions'), ...appDataDirs(context)], 'user'),
    ],
    shared: { ...shared, config: [{ path: join(devinConfigDir(context), 'mcp_config.json'), scope: 'user' }, ...shared.config] },
  };
});
