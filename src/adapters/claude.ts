import { isAbsolute, join } from 'node:path';
import type { AdapterFinding, ScanContext } from '../model.js';
import { agentAdapter } from './shared.js';
import type { Located } from './sink.js';

// Claude Code's user folder: `CLAUDE_CONFIG_DIR` (absolute only) moves settings, skills, plugins and `.claude.json`
// into that folder; otherwise ~/.claude, with `.claude.json` beside it in the home folder.
export function claudeConfigDir(context: ScanContext): string {
  const override = context.env.CLAUDE_CONFIG_DIR;
  return override && isAbsolute(override) ? override : join(context.home, '.claude');
}

function claudeJson(context: ScanContext): string {
  const override = context.env.CLAUDE_CONFIG_DIR;
  return override && isAbsolute(override) ? join(override, '.claude.json') : join(context.home, '.claude.json');
}

// Plugins synced from the user's claude.ai account: plugins/synced/<account>/<plugin>/.claude-plugin/plugin.json. They
// are not in `enabledPlugins` or installed_plugins.json. The folder can be an id, so the name comes from the manifest.
// Dot-folders are Claude Code's own bookkeeping. Layout seen on a real install (2.1.357); it is undocumented.
async function syncedPluginManifests(context: ScanContext, user: string): Promise<{ manifests: Located[]; findings: AdapterFinding[] }> {
  const findings: AdapterFinding[] = [];
  const folders = async (path: string): Promise<string[]> => {
    const listed = await context.fs.list(path);
    if (listed.error) {
      const message = 'plugin directory cannot be read';
      findings.push({ code: 'unreadable-directory', severity: 'warning', message, path, toolId: 'claude-code', kinds: ['plugin'] });
    }
    const paths = (listed.value ?? []).filter(name => !name.startsWith('.')).map(name => join(path, name));
    const types = await Promise.all(paths.map(item => context.fs.stat(item)));
    return paths.filter((_, index) => types[index].value === 'directory');
  };
  const accounts = await folders(join(user, 'plugins', 'synced'));
  const plugins = (await Promise.all(accounts.map(folders))).flat();
  return { manifests: plugins.map(plugin => ({ path: join(plugin, '.claude-plugin', 'plugin.json'), scope: 'user' })), findings };
}

export const claudeAdapter = agentAdapter('claude-code', 'Claude Code', async context => {
  const user = claudeConfigDir(context);
  const synced = await syncedPluginManifests(context, user);
  return {
    findings: synced.findings,
    executable: 'claude',
    config: [
      { path: claudeJson(context), scope: 'user' },
      { path: join(user, 'settings.json'), scope: 'user' },
      { path: join(context.cwd, '.claude', 'settings.json'), scope: 'project' },
      { path: join(context.cwd, '.claude', 'settings.local.json'), scope: 'project' },
      ...synced.manifests,
    ],
    skills: [
      { path: join(user, 'skills'), scope: 'user' },
      { path: join(context.cwd, '.claude', 'skills'), scope: 'project' },
    ],
    // Project .mcp.json is Claude Code's format, but other clients read it too, so alone it shows no install.
    shared: { config: [{ path: join(context.cwd, '.mcp.json'), scope: 'project' }] },
  };
});
