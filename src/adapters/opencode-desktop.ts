import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter } from './shared.js';
import { absolute } from './skill-folders.js';

// Release channels, each installed as an app of its own.
const APPS = ['OpenCode', 'OpenCode Beta', 'OpenCode Dev'];
// Data folder names: `ai.opencode.desktop*` (Electron app) and `rune-opencode*` (its native successor).
const ELECTRON_DATA = ['ai.opencode.desktop', 'ai.opencode.desktop.beta', 'ai.opencode.desktop.dev'];
const NATIVE_DATA = ['rune-opencode', 'rune-opencode.stable', 'rune-opencode.beta'];

function appDirs({ env, home, platform }: ScanContext): { path: string; names: string[] }[] {
  if (platform === 'darwin')
    return ['/Applications', join(home, 'Applications')].flatMap(root =>
      APPS.map(app => ({ path: join(root, `${app}.app`, 'Contents', 'MacOS'), names: [app] })),
    );
  if (platform === 'win32')
    // V2 installs `opencode-desktop.exe` under Programs; V1's installer put `OpenCode.exe` straight in %LOCALAPPDATA%.
    return absolute(env.LOCALAPPDATA).flatMap(root =>
      APPS.flatMap(app => [
        { path: join(root, 'Programs', app), names: [app, 'opencode-desktop'] },
        { path: join(root, app), names: [app] },
      ]),
    );
  // The .deb and .rpm put the app at /usr/bin/opencode, the CLI's name, but only they add this link.
  return APPS.map(app => ({ path: join('/opt', app), names: ['ai.opencode', ...ELECTRON_DATA] }));
}

function dataDirs({ env, home, platform }: ScanContext): string[] {
  const under = (root: string, names: string[]) => names.map(name => join(root, name));
  const all = [...ELECTRON_DATA, ...NATIVE_DATA];
  if (platform === 'darwin') return under(join(home, 'Library', 'Application Support'), all);
  if (platform === 'win32') return absolute(env.APPDATA).flatMap(root => under(root, all));
  const [config = join(home, '.config')] = absolute(env.XDG_CONFIG_HOME);
  const [data = join(home, '.local', 'share')] = absolute(env.XDG_DATA_HOME);
  return [...under(config, ELECTRON_DATA), ...under(data, NATIVE_DATA)];
}

// The desktop app runs OpenCode with the CLI's configuration, which is listed once, under OpenCode (opencode.ts).
export const opencodeDesktopAdapter = agentAdapter('opencode-desktop', 'OpenCode Desktop', context => ({
  executableDirs: appDirs(context),
  config: [],
  data: dataDirs(context).map(path => ({ path, scope: 'user' })),
}));
