import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import { footprintAdapter, nearestConfig, parseConfigObject, workspaceDirs } from './shared.js';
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

// A pnpm, Nx, npm, Yarn or Bun monorepo root, by React Doctor's own rule (isMonorepoRoot in packages/core).
async function isMonorepoRoot({ fs }: ScanContext, dir: string): Promise<boolean> {
  for (const name of ['pnpm-workspace.yaml', 'nx.json']) if ((await fs.stat(join(dir, name))).value === 'file') return true;
  const path = join(dir, 'package.json');
  const text = (await fs.readText(path)).value;
  if (!text) return false;
  try {
    const workspaces = parseConfigObject(path, text).workspaces as { packages?: unknown } | undefined;
    return Array.isArray(workspaces) || Boolean(workspaces?.packages);
  } catch {
    return false;
  }
}

// The folders it looks for a config in: from the current one up to the nearest repository or monorepo root.
async function configDirs(context: ScanContext): Promise<string[]> {
  const dirs = await workspaceDirs(context);
  for (const [index, dir] of dirs.entries()) if (await isMonorepoRoot(context, dir)) return dirs.slice(0, index + 1);
  return dirs;
}

// millionco/react-doctor: a React code checker, usually run through npx, whose installer adds a `react-doctor` skill.
export const reactDoctorAdapter = footprintAdapter('react-doctor', 'React Doctor', async context => [
  ...(await nearestConfig(context, await configDirs(context), configFiles)),
  ...skillProbes(context, 'react-doctor', extraProjectRoots),
]);
