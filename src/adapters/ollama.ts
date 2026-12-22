import { isAbsolute, join } from 'node:path';
import { footprintAdapter, type Probe } from './shared.js';

// Ollama (docs/macos.mdx, docs/windows.mdx, scripts/install.sh): models and config in ~/.ollama on every platform (or
// an absolute $OLLAMA_MODELS); the macOS app's ~/Library/Application Support/Ollama; on Windows %LOCALAPPDATA%\Ollama
// (logs, updates) and %LOCALAPPDATA%\Programs\Ollama (binaries); the Linux service user's /usr/share/ollama/.ollama.
export const ollamaAdapter = footprintAdapter('ollama', 'Ollama', context => {
  const probes: Probe[] = [[join(context.home, '.ollama'), 'user', 'directory']];
  if (context.env.OLLAMA_MODELS && isAbsolute(context.env.OLLAMA_MODELS)) probes.push([context.env.OLLAMA_MODELS, 'user', 'directory']);
  if (context.platform === 'darwin') probes.push([join(context.home, 'Library', 'Application Support', 'Ollama'), 'user', 'directory']);
  const local = context.env.LOCALAPPDATA;
  if (context.platform === 'win32' && local) {
    probes.push([join(local, 'Ollama'), 'user', 'directory'], [join(local, 'Programs', 'Ollama'), 'user', 'directory']);
  }
  probes.push(['/usr/share/ollama/.ollama', 'system', 'directory']);
  return probes;
});
