import { isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { claudeConfigDir } from './claude.js';
import { devinConfigDir } from './devin-files.js';
import type { Probe } from './shared.js';

// Skills folders of the agents that skill installers write to, for a developer tool that ships as a skill. From
// Impeccable's installer (crates/skills/src/providers.rs), plus Codex's and Copilot's own for manual copies.
const homeSkillRoots = [
  ['.claude', 'skills'],
  ['.agents', 'skills'],
  ['.codex', 'skills'],
  ['.copilot', 'skills'],
  ['.cursor', 'skills'],
  ['.gemini', 'skills'],
  ['.gemini', 'config', 'skills'],
  ['.github', 'skills'],
  ['.kiro', 'skills'],
  ['.config', 'opencode', 'skills'],
  ['.dsh', 'skills'],
  ['.hermes', 'skills'],
  ['.pi', 'agent', 'skills'],
  ['.omp', 'agent', 'skills'],
  ['.qoder', 'skills'],
  ['.rovodev', 'skills'],
  ['.trae', 'skills'],
  ['.trae-cn', 'skills'],
  ['.vibe', 'skills'],
  ['workspace', 'custom-skills'],
];
const projectRoots = [
  '.claude',
  '.agents',
  '.agent',
  '.codex',
  '.cursor',
  '.devin',
  '.gemini',
  '.github',
  '.kiro',
  '.opencode',
  '.dsh',
  '.hermes',
  '.pi',
  '.omp',
  '.qoder',
  '.rovodev',
  '.trae',
  '.trae-cn',
  '.vibe',
];

// Only absolute overrides are followed, as for every other adapter.
export const absolute = (value: string | undefined): string[] => (value && isAbsolute(value) ? [value] : []);

function userSkillRoots(context: ScanContext): string[] {
  const { env, home } = context;
  const configDirs = [
    claudeConfigDir(context),
    devinConfigDir(context),
    ...absolute(env.CODEX_HOME),
    ...absolute(env.COPILOT_HOME),
    ...absolute(env.OPENCODE_CONFIG_DIR),
    ...absolute(env.XDG_CONFIG_HOME).map(dir => join(dir, 'opencode')),
    ...absolute(env.HERMES_HOME),
    ...absolute(env.DSH_HOME),
  ];
  return [...new Set([...homeSkillRoots.map(parts => join(home, ...parts)), ...configDirs.map(dir => join(dir, 'skills'))])];
}

// Probes for the skill `name` in every agent's user and project skills folder. `extraProjectRoots` adds project folders
// only this tool's installer uses. In the home folder the project paths are the user's own, so they are left out.
export function skillProbes(context: ScanContext, name: string, extraProjectRoots: string[] = []): Probe[] {
  const { cwd, home } = context;
  const project = cwd === home ? [] : [...projectRoots, ...extraProjectRoots];
  return [
    ...userSkillRoots(context).map((root): Probe => [join(root, name), 'user', 'skill']),
    ...project.map((root): Probe => [join(cwd, root, 'skills', name), 'project', 'skill']),
  ];
}
