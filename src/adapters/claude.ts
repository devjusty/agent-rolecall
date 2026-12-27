import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import type { Adapter, AdapterFinding, ScanContext } from '../model.js';
import { agentAdapter, workspaceDirs } from './shared.js';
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

const at = (paths: string[], scope: Located['scope']): Located[] => paths.map(path => ({ path, scope }));

// Claude Code's machine-wide folder, set up by an administrator.
function systemDir({ env, platform }: ScanContext): string | undefined {
  if (platform === 'darwin') return '/Library/Application Support/ClaudeCode';
  if (platform === 'win32') return env.ProgramFiles && join(env.ProgramFiles, 'ClaudeCode');
  return '/etc/claude-code';
}

// managed-settings.json, then managed-settings.d/*.json in alphabetical order, and the admin's MCP servers.
async function managedConfig(context: ScanContext, system: string): Promise<string[]> {
  const parts = join(system, 'managed-settings.d');
  const names = ((await context.fs.list(parts)).value ?? []).filter(name => name.endsWith('.json') && !name.startsWith('.'));
  return [join(system, 'managed-settings.json'), ...names.map(name => join(parts, name)), join(system, 'managed-mcp.json')];
}

// Claude Code reads the shared project settings.json only in the current directory. It keeps settings.local.json at the
// repository root (not on Windows), and still reads one left in the current directory, which the root's overrides.
export async function claudeProjectSettings(context: ScanContext): Promise<string[]> {
  const root = (await workspaceDirs(context)).at(-1) ?? context.cwd;
  const locals = context.platform === 'win32' ? [context.cwd] : [...new Set([context.cwd, root])];
  return [join(context.cwd, '.claude', 'settings.json'), ...locals.map(dir => join(dir, '.claude', 'settings.local.json'))];
}

// Project instructions at each level. Claude Code reads AGENTS.md only when no level has a CLAUDE.md or CLAUDE.local.md.
async function projectInstructions(context: ScanContext, levels: string[]): Promise<string[]> {
  const own = levels.flatMap(dir => [join(dir, 'CLAUDE.md'), join(dir, '.claude', 'CLAUDE.md'), join(dir, 'CLAUDE.local.md')]);
  const found = await Promise.all(own.map(path => context.fs.stat(path)));
  return found.some(item => item.value === 'file') ? own : levels.map(dir => join(dir, 'AGENTS.md'));
}

const agent = agentAdapter('claude-code', 'Claude Code', async context => {
  const user = claudeConfigDir(context);
  const system = systemDir(context);
  const synced = await syncedPluginManifests(context, user);
  // Claude Code looks above the repository root too, except for skills; the scan stops there, as for other agents.
  const levels = await workspaceDirs(context);
  const folders = levels.map(dir => join(dir, '.claude')).filter(dir => dir !== resolve(user));
  const inFolders = (name: string): Located[] => [
    ...at([join(user, name)], 'user'),
    ...at(
      folders.map(dir => join(dir, name)),
      'project',
    ),
  ];
  return {
    findings: synced.findings,
    projectRoot: levels.at(-1),
    executable: 'claude',
    executableDirs: [{ path: join(context.home, '.local', 'bin'), names: ['claude'] }],
    // From lowest to highest precedence.
    config: [
      ...at([claudeJson(context), join(user, 'settings.json')], 'user'),
      ...at(await claudeProjectSettings(context), 'project'),
      ...at(system ? await managedConfig(context, system) : [], 'system'),
      ...synced.manifests,
    ],
    plain: [...at([join(user, 'CLAUDE.md')], 'user'), ...at(system ? [join(system, 'CLAUDE.md')] : [], 'system')],
    skills: [...inFolders('skills'), ...at(system ? [join(system, '.claude', 'skills')] : [], 'system')],
    rules: inFolders('rules'),
    // .mcp.json is Claude Code's format, but other clients read it and CLAUDE.md too, so alone they show no install.
    shared: {
      config: at(
        levels.map(dir => join(dir, '.mcp.json')),
        'project',
      ),
      plain: at(await projectInstructions(context, levels), 'project'),
    },
  };
});

// The version of a native install: its launcher ~/.local/bin/claude links to ~/.local/share/claude/versions/<version>.
// Only the link's text is read. On Windows the launcher is a copy, so there the version is not known.
async function nativeVersion({ fs, home }: ScanContext): Promise<string | undefined> {
  const bin = join(home, '.local', 'bin');
  const link = (await fs.readLink(join(bin, 'claude'))).value;
  if (!link) return undefined;
  const target = resolve(bin, link);
  const version = basename(target);
  const inVersions = dirname(target) === join(home, '.local', 'share', 'claude', 'versions');
  return inVersions && /^\d[\w.+-]{0,63}$/.test(version) && (await fs.stat(target)).value ? version : undefined;
}

export const claudeAdapter: Adapter = {
  id: agent.id,
  async scan(context) {
    const [result, version] = await Promise.all([agent.scan(context), nativeVersion(context)]);
    if (!version) return result;
    return { ...result, tools: result.tools.map(tool => ({ ...tool, version, installSources: ['native-installer'] })) };
  },
};
