import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import { withNativeVersion } from './native-install.js';
import { agentAdapter } from './shared.js';
import { absolute } from './skill-folders.js';

const CONFIG = 'claude_desktop_config.json';
// The Windows app's MSIX package family, and the program its execution alias points to in that package's folder.
const PACKAGE = 'Claude_pzs8sxrjxfjjc';
const PACKAGED_APP = /[\\/]WindowsApps[\\/]Claude_(\d+(?:\.\d+){1,3})_\w*_\w*_pzs8sxrjxfjjc[\\/]app[\\/]Claude\.exe$/i;

// The app's data folder, which also holds claude_desktop_config.json.
function dataDirs({ env, home, platform }: ScanContext): string[] {
  if (platform === 'darwin') return [join(home, 'Library', 'Application Support', 'Claude')];
  if (platform === 'win32') return absolute(env.APPDATA).map(root => join(root, 'Claude'));
  const [config = join(home, '.config')] = absolute(env.XDG_CONFIG_HOME);
  return [join(config, 'Claude')];
}

// Folders the Windows app keeps under %LOCALAPPDATA% (its MSIX package's own folder, and its data).
function windowsDirs({ env, platform }: ScanContext): { store: string; data: string }[] {
  if (platform !== 'win32') return [];
  return absolute(env.LOCALAPPDATA).map(root => ({ store: join(root, 'Packages', PACKAGE), data: join(root, 'Claude-Data') }));
}

// The one configuration file the app reads. The Windows app has moved its data twice, from %APPDATA% to its package's
// folder to Claude-Data, and can leave old files behind, so an older place counts only when no newer one is in use.
async function configPaths(context: ScanContext): Promise<string[]> {
  const older = dataDirs(context).map(dir => join(dir, CONFIG));
  for (const { store, data } of windowsDirs(context)) {
    const current = join(data, PACKAGE);
    if ((await context.fs.stat(current)).value === 'directory') return [join(current, CONFIG)];
    const packaged = join(store, 'LocalCache', 'Roaming', 'Claude', CONFIG);
    if ((await context.fs.stat(packaged)).value) return [packaged];
  }
  return older;
}

// The Windows app's launcher is an app execution alias: a link that cannot be opened or checked, only read. Where it
// points shows that it is Claude's own, and which version is installed.
async function windowsAlias({ env, fs, platform }: ScanContext): Promise<{ path: string; version: string } | undefined> {
  if (platform !== 'win32') return undefined;
  for (const root of absolute(env.LOCALAPPDATA)) {
    const path = join(root, 'Microsoft', 'WindowsApps', 'claude-desktop.exe');
    const version = PACKAGED_APP.exec((await fs.readLink(path)).value ?? '')?.[1];
    if (version) return { path, version };
  }
  return undefined;
}

const agent = agentAdapter('claude-desktop', 'Claude Desktop', async context => {
  const apps = context.platform === 'darwin' ? ['/Applications', join(context.home, 'Applications')] : [];
  const alias = await windowsAlias(context);
  const data = [...dataDirs(context), ...windowsDirs(context).flatMap(dirs => [dirs.store, dirs.data])];
  return {
    executable: 'claude-desktop',
    executableDirs: apps.map(root => ({ path: join(root, 'Claude.app', 'Contents', 'MacOS'), names: ['Claude'] })),
    launchers: alias ? [alias.path] : [],
    config: (await configPaths(context)).map(path => ({ path, scope: 'user' })),
    data: data.map(path => ({ path, scope: 'user' })),
  };
});

// The Claude app for chat, Cowork and Claude Code sessions. Its MCP servers are its own: the Claude Code CLI does not read them.
export const claudeDesktopAdapter = withNativeVersion(agent, async context => (await windowsAlias(context))?.version, 'msix');
