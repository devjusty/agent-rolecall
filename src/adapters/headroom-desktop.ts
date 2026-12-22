import { isAbsolute, join } from 'node:path';
import { footprintAdapter, type Probe } from './shared.js';

// gglucass/headroom-desktop: Tauri tray app. Its data folder is dirs::data_local_dir()/Headroom (src-tauri/src/storage.rs):
// ~/Library/Application Support on macOS, %LOCALAPPDATA% on Windows, absolute $XDG_DATA_HOME or ~/.local/share on Linux.
export const headroomDesktopAdapter = footprintAdapter('headroom-desktop', 'Headroom Desktop', context => {
  const xdg =
    context.env.XDG_DATA_HOME && isAbsolute(context.env.XDG_DATA_HOME) ? context.env.XDG_DATA_HOME : join(context.home, '.local', 'share');
  const probes: Probe[] = [
    [join(xdg, 'Headroom'), 'user', 'directory'],
    [join(context.home, 'Library', 'Application Support', 'Headroom'), 'user', 'directory'],
  ];
  if (context.platform === 'win32' && context.env.LOCALAPPDATA)
    probes.push([join(context.env.LOCALAPPDATA, 'Headroom'), 'user', 'directory']);
  return probes;
});
