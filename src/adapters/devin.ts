import { basename, dirname, isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { devinCliFiles, devinCommonFiles, devinDesktopFiles, located, mergeFiles } from './devin-files.js';
import { isVersion, launcherTarget, withNativeVersion } from './native-install.js';
import { agentAdapter, workspaceDirs } from './shared.js';

// The Devin CLI (`devin`; Homebrew cask `devin-cli`). Besides its own files it reads the project files both Devin
// products share, and imports Devin Desktop's.
const agent = agentAdapter('devin', 'Devin CLI', async context => {
  const levels = await workspaceDirs(context);
  const shared = mergeFiles(await devinCommonFiles(context), await devinDesktopFiles(context));
  return {
    ...devinCliFiles(context),
    executable: 'devin',
    executableDirs: [{ path: join(context.home, '.local', 'bin'), names: ['devin'] }],
    shared: {
      ...shared,
      skills: [...shared.skills, ...located('project', ...levels.map(dir => join(dir, '.codeium', 'skills')))],
      // Subagent profiles (no component kind for subagents yet): presence only.
      data: located('project', ...levels.map(dir => join(dir, '.devin', 'agents'))),
    },
  };
});

// Devin's install script links ~/.local/bin/devin to `_versions/current/bin/devin` in its data folder, and `current` to
// the version's folder. A launcher made under an older folder name still goes through that name.
async function installedVersion(context: ScanContext): Promise<string | undefined> {
  const launcher = await launcherTarget(context, join(context.home, '.local', 'bin', 'devin'));
  const xdg = context.env.XDG_DATA_HOME;
  const data = xdg && isAbsolute(xdg) ? xdg : join(context.home, '.local', 'share');
  const current = (folder: string) => join(data, folder, 'cli', '_versions', 'current');
  const known = ['devin', 'cognition', 'chisel'].map(folder => join(current(folder), 'bin', 'devin'));
  if (!launcher || !known.includes(launcher)) return undefined;
  const target = await launcherTarget(context, current('devin'));
  if (!target || dirname(target) !== dirname(current('devin'))) return undefined;
  const version = basename(target);
  return isVersion(version) && (await context.fs.stat(join(target, 'bin', 'devin'))).value ? version : undefined;
}

export const devinAdapter = withNativeVersion(agent, installedVersion);
