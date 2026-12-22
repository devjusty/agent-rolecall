import { isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { claudeConfigDir } from './claude.js';
import { footprintAdapter, type Probe } from './shared.js';

// open-gsd/gsd-core: the installer writes gsd-file-manifest.json into each runtime's config folder. The folders and
// their override variables follow its capability registry (capabilities/<runtime>/capability.json, configHome).
// A bare project .planning/ is skipped (a cloned repo can ship it).
const runtimes: { env: string[]; dirs: string[][] }[] = [
  { env: ['CODEX_HOME'], dirs: [['.codex']] },
  { env: ['COPILOT_CONFIG_DIR', 'COPILOT_HOME'], dirs: [['.copilot']] },
  { env: ['OPENCODE_CONFIG_DIR'], dirs: [['.config', 'opencode'], ['.opencode']] },
  { env: ['KILO_CONFIG_DIR'], dirs: [['.config', 'kilo'], ['.kilo']] },
  {
    env: ['ANTIGRAVITY_CONFIG_DIR'],
    dirs: [
      ['.gemini', 'antigravity'],
      ['.gemini', 'antigravity-ide'],
      ['.gemini', 'antigravity-cli'],
    ],
  },
  { env: ['AUGMENT_CONFIG_DIR'], dirs: [['.augment']] },
  { env: ['CLINE_CONFIG_DIR'], dirs: [['.cline']] },
  { env: ['CODEBUDDY_CONFIG_DIR'], dirs: [['.codebuddy']] },
  { env: ['CURSOR_CONFIG_DIR'], dirs: [['.cursor']] },
  { env: ['HERMES_HOME'], dirs: [['.hermes']] },
  { env: ['KIMI_CODE_HOME'], dirs: [['.kimi-code']] },
  { env: ['KIMI_CONFIG_DIR'], dirs: [['.config', 'agents'], ['.agents']] },
  { env: ['PI_CODING_AGENT_DIR'], dirs: [['.pi', 'agent']] },
  { env: ['QWEN_CONFIG_DIR'], dirs: [['.qwen']] },
  { env: ['TRAE_CONFIG_DIR'], dirs: [['.trae']] },
  { env: ['WINDSURF_CONFIG_DIR'], dirs: [['.codeium', 'windsurf']] },
  { env: ['ZCODE_CONFIG_DIR'], dirs: [['.zcode']] },
];
const projectRoots = ['.claude', '.codex', '.opencode'];

function userDirs(context: ScanContext): string[] {
  const xdg = context.env.XDG_CONFIG_HOME;
  const dirs = [claudeConfigDir(context)];
  for (const runtime of runtimes) {
    // Only absolute overrides are followed, as for every other adapter.
    for (const name of runtime.env) {
      const value = context.env[name];
      if (value && isAbsolute(value)) dirs.push(value);
    }
    for (const parts of runtime.dirs) dirs.push(join(context.home, ...parts));
  }
  if (xdg && isAbsolute(xdg)) dirs.push(join(xdg, 'opencode'), join(xdg, 'kilo'));
  return [...new Set(dirs)];
}

export const gsdAdapter = footprintAdapter('gsd-core', 'GSD Core', context => [
  ...userDirs(context).map((dir): Probe => [join(dir, 'gsd-file-manifest.json'), 'user', 'file']),
  ...projectRoots.map((root): Probe => [join(context.cwd, root, 'gsd-file-manifest.json'), 'project', 'file']),
]);
