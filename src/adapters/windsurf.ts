import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import {
  codeiumChannels,
  devinCliFiles,
  devinCommonFiles,
  devinDesktopFiles,
  devinSystemDirs,
  located,
  mergeFiles,
} from './devin-files.js';
import { agentAdapter, workspaceDirs } from './shared.js';

// The VS Code-derived per-user data folder, new (Devin) and legacy (Windsurf) names.
function appDataDirs(context: ScanContext): string[] {
  const base =
    context.platform === 'darwin'
      ? join(context.home, 'Library', 'Application Support')
      : context.platform === 'win32'
        ? context.env.APPDATA
        : join(context.home, '.config');
  return base ? [join(base, 'Devin'), join(base, 'Windsurf')] : [];
}

// The Windsurf IDE, renamed Devin Desktop by Cognition on 2026-06-02 (Homebrew cask `devin-desktop`; `windsurf` is
// an alias). Its local agent is the Devin CLI's (devin.ts) and reads the same files; the older ~/.codeium/<channel> and
// .windsurf/ paths come from its former agent, Cascade.
export const windsurfAdapter = agentAdapter('windsurf', 'Devin Desktop (formerly Windsurf)', async context => {
  const channels = codeiumChannels(context);
  const system = devinSystemDirs(context);
  const levels = await workspaceDirs(context);
  const own = await devinDesktopFiles(context);
  return {
    // Launchers also live in ~/.codeium/<channel>/bin, usually not on PATH; `surf` is checked only there.
    executable: ['devin-desktop', 'windsurf'],
    executableDirs: channels.map(dir => ({ path: join(dir, 'bin'), names: ['devin-desktop', 'windsurf', 'surf'] })),
    config: [...own.config, ...located('user', join(context.home, '.codeium', 'mcp_config.json'))],
    plain: [...located('user', ...channels.map(dir => join(dir, 'memories', 'global_rules.md'))), ...own.plain],
    rules: [...own.rules, ...located('system', ...system.map(dir => join(dir, 'rules')))],
    skills: [...own.skills, ...located('system', ...system.map(dir => join(dir, 'skills')))],
    // Workflows (no component kind yet), extensions and the app data folder: presence only.
    data: [
      ...located('user', ...channels.map(dir => join(dir, 'global_workflows'))),
      ...located('project', ...levels.flatMap(dir => ['.windsurf', '.devin'].map(name => join(dir, name, 'workflows')))),
      ...located('system', ...system.map(dir => join(dir, 'workflows'))),
      ...located('user', join(context.home, '.devin', 'extensions'), join(context.home, '.windsurf', 'extensions')),
      ...located('user', ...appDataDirs(context)),
    ],
    shared: mergeFiles(await devinCliFiles(context), await devinCommonFiles(context)),
  };
});
