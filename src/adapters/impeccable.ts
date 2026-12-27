import { isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { claudeConfigDir } from './claude.js';
import { footprintAdapter, type Probe } from './shared.js';
import { devinConfigDir } from './windsurf.js';

// pbakaus/impeccable: a design skill plus the npm CLI that installs it, usually run through npx. The skill folders
// follow its installer (crates/skills/src/providers.rs), plus Codex's and Copilot's own for manual copies; ~/.impeccable ($IMPECCABLE_HOME) holds its downloaded engine.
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
const absolute = (value: string | undefined): string[] => (value && isAbsolute(value) ? [value] : []);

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

function projectProbes({ cwd, home }: ScanContext): Probe[] {
  // In the home folder these paths are the user's own.
  if (cwd === home) return [];
  return [
    ...projectRoots.map((root): Probe => [join(cwd, root, 'skills', 'impeccable'), 'project', 'skill']),
    // The rest of a project .impeccable/ is mostly screenshots, caches and runtime state.
    [join(cwd, '.impeccable', 'config.json'), 'project', 'file'],
  ];
}

export const impeccableAdapter = footprintAdapter('impeccable', 'Impeccable', context => [
  [absolute(context.env.IMPECCABLE_HOME)[0] ?? join(context.home, '.impeccable'), 'user', 'directory'],
  ...userSkillRoots(context).map((root): Probe => [join(root, 'impeccable'), 'user', 'skill']),
  ...projectProbes(context),
]);
