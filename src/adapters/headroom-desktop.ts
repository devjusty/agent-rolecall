import { isAbsolute, join } from 'node:path';
import { footprintAdapter } from './shared.js';

// gglucass/headroom-desktop: Tauri tray app; app data is <data_local_dir>/Headroom
// (~/.local/share or absolute $XDG_DATA_HOME on Linux, Application Support on macOS).
export const headroomDesktopAdapter = footprintAdapter('headroom-desktop', 'Headroom Desktop', context => {
  const xdg =
    context.env.XDG_DATA_HOME && isAbsolute(context.env.XDG_DATA_HOME) ? context.env.XDG_DATA_HOME : join(context.home, '.local', 'share');
  return [
    [join(xdg, 'Headroom'), 'user', 'directory'],
    [join(context.home, 'Library', 'Application Support', 'Headroom'), 'user', 'directory'],
  ];
});
