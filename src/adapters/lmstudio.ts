import { join } from 'node:path';
import { footprintAdapter, type Probe } from './shared.js';

// LM Studio: ~/.lmstudio (models, bin/lms, config; also the headless llmster install); ~/.cache/lm-studio is the
// pre-0.3 location. The desktop app's data folder (from the Homebrew cask's zap list): ~/Library/Application
// Support/LM Studio on macOS, ~/.config/LM Studio on Linux; %APPDATA%\LM Studio on Windows (Electron default, assumed).
export const lmstudioAdapter = footprintAdapter('lm-studio', 'LM Studio', context => {
  const probes: Probe[] = [
    [join(context.home, '.lmstudio'), 'user', 'directory'],
    [join(context.home, '.cache', 'lm-studio'), 'user', 'directory'],
  ];
  if (context.platform === 'darwin') probes.push([join(context.home, 'Library', 'Application Support', 'LM Studio'), 'user', 'directory']);
  if (context.platform === 'linux') probes.push([join(context.home, '.config', 'LM Studio'), 'user', 'directory']);
  if (context.platform === 'win32' && context.env.APPDATA) probes.push([join(context.env.APPDATA, 'LM Studio'), 'user', 'directory']);
  return probes;
});
