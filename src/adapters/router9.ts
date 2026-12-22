import { join } from 'node:path';
import { footprintAdapter, type Probe } from './shared.js';

// decolua/9router (src/lib/dataDir.js): local AI proxy; state in ~/.9router, or %APPDATA%\9router on Windows. Its
// DATA_DIR override is not followed (too generic a name).
export const router9Adapter = footprintAdapter('9router', '9Router', context => {
  const probes: Probe[] = [[join(context.home, '.9router'), 'user', 'directory']];
  const appData = context.env.APPDATA || join(context.home, 'AppData', 'Roaming');
  if (context.platform === 'win32') probes.push([join(appData, '9router'), 'user', 'directory']);
  return probes;
});
