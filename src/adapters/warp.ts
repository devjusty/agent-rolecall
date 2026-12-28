import { isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter, workspaceDirs } from './shared.js';
import type { Located } from './sink.js';
import { absolute } from './skill-folders.js';

const user = (path: string): Located => ({ path, scope: 'user' });
const project = (path: string): Located => ({ path, scope: 'project' });

// The folders holding `settings.toml`, one per release channel (Stable, Preview).
function settingsDirs(context: ScanContext): string[] {
  if (context.platform === 'win32') {
    const local = context.env.LOCALAPPDATA;
    return local ? ['Warp', 'WarpPreview'].map(channel => join(local, 'warp', channel, 'config')) : [];
  }
  if (context.platform === 'darwin') return ['.warp', '.warp-preview'].map(name => join(context.home, name));
  const xdg = context.env.XDG_CONFIG_HOME;
  const base = xdg && isAbsolute(xdg) ? xdg : join(context.home, '.config');
  return ['warp-terminal', 'warp-terminal-preview'].map(name => join(base, name));
}

// The Warp Agent CLI keeps its own settings.toml and .mcp.json, apart from the app's.
function cliConfigDirs(context: ScanContext): string[] {
  if (context.platform === 'darwin') return [join(context.home, '.warp_cli')];
  return settingsDirs(context)
    .slice(0, 1)
    .map(stable => join(stable, 'cli'));
}

// Where the Warp Agent CLI's install script puts its files (`tui`) and its `warp` launcher (`bin`).
function cliDirs(context: ScanContext): { tui: string; bin: string } | undefined {
  if (context.platform !== 'win32') return { tui: join(context.home, '.warp', 'tui'), bin: join(context.home, '.local', 'bin') };
  const local = context.env.LOCALAPPDATA;
  return local ? { tui: join(local, 'Warp', 'tui'), bin: join(local, 'Warp', 'bin') } : undefined;
}

// Where the Windows app's installer puts it, for one user or for all: `warp.exe`, and its `oz` launcher in `bin`.
function windowsAppDirs({ env, platform }: ScanContext): { path: string; names: string[] }[] {
  if (platform !== 'win32') return [];
  const roots = [...absolute(env.LOCALAPPDATA).map(local => join(local, 'Programs')), ...absolute(env.ProgramFiles)];
  return roots.flatMap(root => [
    { path: join(root, 'Warp'), names: ['warp'] },
    { path: join(root, 'Warp', 'bin'), names: ['oz'] },
  ]);
}

// Warp, a terminal with a built-in agent, plus its two command-line agents: the Warp Agent CLI (`warp`) and the older
// Oz CLI (`oz`). Both names are too generic for a PATH check, so they count only in Warp's own install folders. MCP servers
// and skills are in ~/.warp on every platform and channel.
export const warpAdapter = agentAdapter('warp', 'Warp', async context => {
  const warpHome = join(context.home, '.warp');
  const cli = cliDirs(context);
  // The home folder's own files are user scope, never project scope.
  const notHome = (dir: string) => dir !== context.home;
  const levels = await workspaceDirs(context);
  const projectDirs = levels.filter(notHome);
  // Warp reads project MCP files only at the repository root.
  const root = levels.slice(-1).filter(notHome);
  return {
    executable: ['warp-terminal', 'oz-preview'],
    executableDirs: [...(cli ? [{ path: cli.bin, names: ['warp'] }] : []), ...windowsAppDirs(context)],
    data: cli ? [user(cli.tui)] : [],
    config: [
      ...settingsDirs(context).map(dir => user(join(dir, 'settings.toml'))),
      user(join(warpHome, '.mcp.json')),
      ...cliConfigDirs(context).flatMap(dir => [user(join(dir, 'settings.toml')), user(join(dir, '.mcp.json'))]),
      ...root.map(dir => project(join(dir, '.warp', '.mcp.json'))),
    ],
    skills: [user(join(warpHome, 'skills')), ...projectDirs.map(dir => project(join(dir, '.warp', 'skills')))],
    plain: projectDirs.map(dir => project(join(dir, 'WARP.md'))),
    shared: {
      config: root.flatMap(dir => [project(join(dir, '.mcp.json')), project(join(dir, '.agents', '.mcp.json'))]),
      plain: [user(join(context.home, '.agents', 'AGENTS.md')), ...projectDirs.map(dir => project(join(dir, 'AGENTS.md')))],
    },
  };
});
