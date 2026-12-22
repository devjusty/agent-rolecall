import { join } from 'node:path';
import { footprintAdapter, type Probe } from './shared.js';

// CodeRabbit CLI (docs.coderabbit.ai/cli). ~/.coderabbit holds its state (sign-in, reviews, skills); only its presence
// is checked, never its files. Repository config is the CodeRabbit review service's, so a cloned repo can carry it.
export const coderabbitAdapter = footprintAdapter('coderabbit', 'CodeRabbit CLI', context => {
  const probes: Probe[] = [
    [join(context.home, '.coderabbit'), 'user', 'directory'],
    ...['.coderabbit.yaml', '.coderabbit.yml', '.coderabbit.config.ts'].map((name): Probe => [join(context.cwd, name), 'project', 'file']),
    [join(context.cwd, '.coderabbit'), 'project', 'directory'],
  ];
  // The Windows installer's per-user folder, usually not on PATH until a new shell.
  if (context.platform === 'win32' && context.env.LOCALAPPDATA) {
    probes.push([join(context.env.LOCALAPPDATA, 'Programs', 'coderabbit'), 'user', 'directory']);
  }
  return probes;
});
