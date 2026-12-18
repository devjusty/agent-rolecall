import { isAbsolute, join } from 'node:path';
import { footprintAdapter, type Probe } from './shared.js';

// Ollama: per-user ~/.ollama (or absolute $OLLAMA_MODELS) and the Linux service account's /usr/share/ollama/.ollama.
export const ollamaAdapter = footprintAdapter('ollama', 'Ollama', context => {
  const probes: Probe[] = [[join(context.home, '.ollama'), 'user', 'directory']];
  if (context.env.OLLAMA_MODELS && isAbsolute(context.env.OLLAMA_MODELS)) probes.push([context.env.OLLAMA_MODELS, 'user', 'directory']);
  probes.push(['/usr/share/ollama/.ollama', 'system', 'directory']);
  return probes;
});
