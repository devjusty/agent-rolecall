import { join } from 'node:path';
import { footprintAdapter, type Probe } from './shared.js';
import { skillProbes } from './skill-folders.js';

// Config names in its lookup order (packages/core/src/load-config.ts), then the older name it still reads.
const configFiles = [
  ...['ts', 'mts', 'cts', 'js', 'mjs', 'cjs', 'json', 'jsonc'].map(extension => `doctor.config.${extension}`),
  'react-doctor.config.json',
];

// Project folders its installer (agent-install 0.0.5) writes skills to, beyond the shared list.
const extraProjectRoots = [
  '.adal',
  '.aider-desk',
  '.augment',
  '.bob',
  '.codeartsdoer',
  '.codebuddy',
  '.codemaker',
  '.codestudio',
  '.commandcode',
  '.continue',
  '.cortex',
  '.crush',
  '.factory',
  '.forge',
  '.goose',
  '.iflow',
  '.junie',
  '.kilocode',
  '.kode',
  '.mcpjam',
  '.mux',
  '.neovate',
  '.openhands',
  '.pochi',
  '.qwen',
  '.roo',
  '.tabnine/agent',
  '.windsurf',
  '.zencoder',
];

// millionco/react-doctor: a React code checker, usually run through npx, whose installer adds a `react-doctor` skill.
export const reactDoctorAdapter = footprintAdapter('react-doctor', 'React Doctor', context => [
  ...configFiles.map((name): Probe => [join(context.cwd, name), 'project', 'file']),
  ...skillProbes(context, 'react-doctor', extraProjectRoots),
]);
