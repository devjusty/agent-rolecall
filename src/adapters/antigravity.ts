import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter, workspaceDirs } from './shared.js';
import type { Located } from './sink.js';

const at = (paths: string[], scope: Located['scope']): Located[] => paths.map(path => ({ path, scope }));

// The per-user app data folder under the platform's application-support root.
export function appSupport(context: ScanContext, name: string): string[] {
  if (context.platform === 'darwin') return [join(context.home, 'Library', 'Application Support', name)];
  if (context.platform === 'win32') return context.env.APPDATA ? [join(context.env.APPDATA, name)] : [];
  return [join(context.home, '.config', name)];
}

// The MCP file before ~/.gemini/config. Once the new file is in use, the old one can stay behind empty, which says nothing.
async function legacyMcp({ fs }: ScanContext, legacy: string, current: string): Promise<string[]> {
  const [old, now] = await Promise.all([legacy, current].map(path => fs.readText(path)));
  return old.value?.trim() === '' && now.value?.trim() ? [] : [legacy];
}

// Customization files all three Antigravity products (app, IDE, CLI) read: ~/.gemini/config, the legacy
// ~/.gemini/antigravity skills and MCP file, global AGENTS.md/GEMINI.md, and project `.agents/` files and rules from the
// repository root down. Shared, so they never show a product on their own. ~/.gemini/GEMINI.md is also Gemini CLI's own.
export async function antigravityShared(context: ScanContext) {
  const gemini = join(context.home, '.gemini');
  const config = join(gemini, 'config');
  const project = join(context.cwd, '.agents');
  const levels = await workspaceDirs(context);
  return {
    config: [
      ...at(
        ['mcp_config.json', 'hooks.json', 'config.json'].map(file => join(config, file)),
        'user',
      ),
      ...at(await legacyMcp(context, join(gemini, 'antigravity', 'mcp_config.json'), join(config, 'mcp_config.json')), 'user'),
      ...at([join(project, 'mcp_config.json'), join(project, 'hooks.json')], 'project'),
    ],
    plain: [
      ...at(
        [gemini, config].flatMap(dir => [join(dir, 'AGENTS.md'), join(dir, 'GEMINI.md')]),
        'user',
      ),
      ...at(
        levels.flatMap(dir => [join(dir, 'AGENTS.md'), join(dir, 'GEMINI.md')]),
        'project',
      ),
    ],
    // Project `.agents/skills` is a shared skill root that no agent claims (adapters/generic.ts reports it).
    skills: at([join(config, 'skills'), join(gemini, 'antigravity', 'skills')], 'user'),
    rules: [
      ...at([join(config, 'rules')], 'user'),
      ...at(
        levels.map(dir => join(dir, '.agents', 'rules')),
        'project',
      ),
    ],
    plugins: [...at([join(config, 'plugins')], 'user'), ...at([join(project, 'plugins')], 'project')],
  };
}

// Google's Antigravity 2.0 desktop app (cask `antigravity`, Antigravity.app). Before 2.0 (May 2026) that cask, app and
// these folders were the VS Code-based IDE, so an install not yet updated looks the same; the name says so. Only the
// pre-2.0 IDE has the `antigravity` launcher (the 2.0 app has none). The current IDE and the CLI are antigravity-ide.ts
// and antigravity-cli.ts.
export const antigravityAdapter = agentAdapter('antigravity', 'Antigravity app (2.0, or IDE before 2.0)', async context => ({
  executable: 'antigravity',
  config: [],
  data: at(
    [join(context.home, '.gemini', 'antigravity'), join(context.home, '.antigravity'), ...appSupport(context, 'Antigravity')],
    'user',
  ),
  shared: await antigravityShared(context),
}));
