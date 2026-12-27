import { join } from 'node:path';
import { footprintAdapter, nearestConfig, type Probe, workspaceDirs } from './shared.js';

const configFiles = ['.coderabbit.yaml', '.coderabbit.yml', '.coderabbit.config.ts'];

// CodeRabbit CLI (docs.coderabbit.ai/cli). ~/.coderabbit holds its state (sign-in, reviews, skills); only its presence
// is checked, never its files. Repository config is the CodeRabbit review service's, so a cloned repo can carry it.
export const coderabbitAdapter = footprintAdapter('coderabbit', 'CodeRabbit CLI', async context => {
  // For each name the CLI checks the review folder, then the repository root, and no folder between them.
  const dirs = [context.cwd, ...(await workspaceDirs(context)).slice(-1)];
  const config = await Promise.all(configFiles.map(name => nearestConfig(context, dirs, [name])));
  const probes: Probe[] = [
    [join(context.home, '.coderabbit'), 'user', 'directory'],
    ...config.flat(),
    [join(context.cwd, '.coderabbit'), 'project', 'directory'],
  ];
  // The Windows installer's per-user folder, usually not on PATH until a new shell.
  if (context.platform === 'win32' && context.env.LOCALAPPDATA) {
    probes.push([join(context.env.LOCALAPPDATA, 'Programs', 'coderabbit'), 'user', 'directory']);
  }
  return probes;
});
