import { join } from 'node:path';
import { claudeConfigDir } from './claude.js';
import { footprintAdapter, type Probe } from './shared.js';

// affaan-m/ECC. Each install target (scripts/lib/install-targets/*.js) writes its install state into the target's
// root: `ecc-install-state.json`, or `ecc/install-state.json` for Claude and Grok. ~/.ecc holds its control pane and
// memory vault; ~/.claude/rules/ecc its Claude rules.
const homeTargets = [
  ['.codex'],
  ['.gemini', 'config', 'plugins', 'ecc'],
  ['.atomcode'],
  ['.hermes'],
  ['.kimi-code'],
  ['.openclaw'],
  ['.config', 'opencode'],
  ['.qwen'],
];
const projectTargets = [
  '.adal',
  '.agents',
  '.codebuddy',
  '.continue',
  '.cursor',
  '.gemini',
  '.github',
  '.joycode',
  '.kimi-code',
  '.vibe',
  '.zed',
];

export const eccAdapter = footprintAdapter('ecc', 'ECC', context => [
  [join(claudeConfigDir(context), 'ecc', 'install-state.json'), 'user', 'file'],
  [join(context.home, '.grok', 'ecc', 'install-state.json'), 'user', 'file'],
  ...homeTargets.map((parts): Probe => [join(context.home, ...parts, 'ecc-install-state.json'), 'user', 'file']),
  [join(context.cwd, '.claude', 'ecc', 'install-state.json'), 'project', 'file'],
  ...projectTargets.map((root): Probe => [join(context.cwd, root, 'ecc-install-state.json'), 'project', 'file']),
  [join(claudeConfigDir(context), 'rules', 'ecc'), 'user', 'directory'],
  [join(context.home, '.ecc'), 'user', 'directory'],
]);
