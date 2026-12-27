import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter, workspaceDirs } from './shared.js';
import type { Located } from './sink.js';
import { absolute } from './skill-folders.js';

// OpenCode's user configuration folder: $OPENCODE_CONFIG_DIR, else `opencode` under $XDG_CONFIG_HOME or ~/.config
// (on every platform).
function userDir({ env, home }: ScanContext): string {
  const [custom] = absolute(env.OPENCODE_CONFIG_DIR);
  const [xdg = join(home, '.config')] = absolute(env.XDG_CONFIG_HOME);
  return custom ?? join(xdg, 'opencode');
}

// The machine-wide folder an administrator sets up. OpenCode takes ProgramData on the Windows system drive.
function systemDir({ env, platform }: ScanContext): string | undefined {
  if (platform === 'darwin') return '/Library/Application Support/opencode';
  if (platform === 'win32') return env.ProgramData && join(env.ProgramData, 'opencode');
  return '/etc/opencode';
}

// Folders laid out like the user folder: config files, skills and plugins. OpenCode looks for `.opencode` up to the
// filesystem root; the scan stops at the repository root, as for other agents.
function configFolders(context: ScanContext, levels: string[]): Located[] {
  const system = systemDir(context);
  return [
    { path: userDir(context), scope: 'user' },
    ...levels.map(dir => ({ path: join(dir, '.opencode'), scope: 'project' as const })),
    ...(system ? [{ path: system, scope: 'system' as const }] : []),
  ];
}

const inEach = (folders: Located[], names: string[]): Located[] =>
  folders.flatMap(({ path, scope }) => names.map(name => ({ path: join(path, name), scope })));

// Every `opencode.json[c]` that applies, also read by the --lsp adapter.
export async function opencodeConfigFiles(context: ScanContext): Promise<Located[]> {
  const levels = await workspaceDirs(context);
  const user = userDir(context);
  const projects = levels.filter(dir => dir !== user).map(path => ({ path, scope: 'project' as const }));
  return [
    ...inEach([...configFolders(context, levels), ...projects], ['opencode.json', 'opencode.jsonc']),
    ...absolute(context.env.OPENCODE_CONFIG).map(path => ({ path, scope: 'user' as const })),
  ];
}

export const opencodeAdapter = agentAdapter('opencode', 'OpenCode', async context => {
  const levels = await workspaceDirs(context);
  const folders = configFolders(context, levels);
  const names = ['opencode', 'opencode2'];
  return {
    executable: names,
    // The install script's folder, which may not be on PATH.
    executableDirs: [{ path: join(context.home, '.opencode', 'bin'), names }],
    config: await opencodeConfigFiles(context),
    plain: [{ path: join(userDir(context), 'AGENTS.md'), scope: 'user' }],
    skills: inEach(folders, ['skills', 'skill']),
    plugins: inEach(folders, ['plugins', 'plugin']),
    shared: { plain: levels.map(dir => ({ path: join(dir, 'AGENTS.md'), scope: 'project' })) },
  };
});
