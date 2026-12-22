import { isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { footprintAdapter, type Probe } from './shared.js';

// herdrdev/herdr (src/config/io.rs): config in $XDG_CONFIG_HOME/herdr, else ~/.config/herdr (%APPDATA%\herdr on
// Windows); state in $XDG_STATE_HOME/herdr, else ~/.local/state/herdr (%LOCALAPPDATA%\herdr on Windows). Without
// those variables, Windows falls back to the profile's AppData\Roaming and AppData\Local.
function dir(context: ScanContext, xdgVar: string, windowsVar: string, windowsFallback: string, fallback: string[]): string {
  const xdg = context.env[xdgVar];
  if (xdg && isAbsolute(xdg)) return join(xdg, 'herdr');
  if (context.platform === 'win32') {
    return join(context.env[windowsVar] || join(context.home, 'AppData', windowsFallback), 'herdr');
  }
  return join(context.home, ...fallback, 'herdr');
}

export const herdrAdapter = footprintAdapter('herdr', 'Herdr', context => [
  [dir(context, 'XDG_CONFIG_HOME', 'APPDATA', 'Roaming', ['.config']), 'user', 'directory'] satisfies Probe,
  [dir(context, 'XDG_STATE_HOME', 'LOCALAPPDATA', 'Local', ['.local', 'state']), 'user', 'directory'] satisfies Probe,
]);
