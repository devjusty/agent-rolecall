import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter } from './shared.js';
import { absolute } from './skill-folders.js';

// The app's data folder, which also holds claude_desktop_config.json.
function dataDirs({ env, home, platform }: ScanContext): string[] {
  if (platform === 'darwin') return [join(home, 'Library', 'Application Support', 'Claude')];
  if (platform === 'win32') return absolute(env.APPDATA).map(root => join(root, 'Claude'));
  const [config = join(home, '.config')] = absolute(env.XDG_CONFIG_HOME);
  return [join(config, 'Claude')];
}

// Folders the Windows app keeps under %LOCALAPPDATA% (its MSIX package's own folder, and its data).
function windowsDirs({ env, platform }: ScanContext): string[] {
  if (platform !== 'win32') return [];
  return absolute(env.LOCALAPPDATA).flatMap(root => [join(root, 'Packages', 'Claude_pzs8sxrjxfjjc'), join(root, 'Claude-Data')]);
}

// The Claude app for chat, Cowork and Claude Code sessions. Its MCP servers are its own: the Claude Code CLI does not read them.
export const claudeDesktopAdapter = agentAdapter('claude-desktop', 'Claude Desktop', context => {
  const data = dataDirs(context);
  const apps = context.platform === 'darwin' ? ['/Applications', join(context.home, 'Applications')] : [];
  return {
    executable: 'claude-desktop',
    executableDirs: apps.map(root => ({ path: join(root, 'Claude.app', 'Contents', 'MacOS'), names: ['Claude'] })),
    config: data.map(dir => ({ path: join(dir, 'claude_desktop_config.json'), scope: 'user' })),
    data: [...data, ...windowsDirs(context)].map(path => ({ path, scope: 'user' })),
  };
});
