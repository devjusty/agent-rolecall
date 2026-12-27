import { isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { workspaceDirs } from './shared.js';
import type { Located } from './sink.js';

// The files of the two Devin products. Devin Desktop (windsurf.ts) runs the same local agent as the Devin CLI
// (devin.ts), so each reads the other's files; every group below says whose files they are.
type Files = { config: Located[]; plain: Located[]; rules: Located[]; skills: Located[] };

export const located = (scope: Located['scope'], ...paths: string[]): Located[] => paths.map(path => ({ path, scope }));

// Release channels; each keeps its own folder under ~/.codeium.
const CHANNELS = ['windsurf', 'windsurf-next', 'windsurf-insiders'];

const INSTRUCTIONS = ['AGENTS.md', 'AGENTS.local.md', 'AGENT.md'];

// Devin's user config dir (`$XDG_CONFIG_HOME/devin`, `~/.config/devin`, or `%APPDATA%\devin`).
export function devinConfigDir(context: ScanContext): string {
  if (context.platform === 'win32' && context.env.APPDATA) return join(context.env.APPDATA, 'devin');
  const xdg = context.env.XDG_CONFIG_HOME;
  return join(xdg && isAbsolute(xdg) ? xdg : join(context.home, '.config'), 'devin');
}

// The per-channel ~/.codeium folders: Devin Desktop's own, imported by the Devin CLI.
export function codeiumChannels(context: ScanContext): string[] {
  return CHANNELS.map(channel => join(context.home, '.codeium', channel));
}

// Admin-managed, per-machine folders (new `Devin` and legacy `Windsurf` names).
export function devinSystemDirs(context: ScanContext): string[] {
  const names = ['Devin', 'Windsurf'];
  if (context.platform === 'darwin') return names.map(name => join('/Library', 'Application Support', name));
  if (context.platform === 'win32') return context.env.ProgramData ? names.map(name => join(context.env.ProgramData as string, name)) : [];
  return names.map(name => join('/etc', name.toLowerCase()));
}

// The Devin CLI's own files: its user configuration, `~/.devin` rules, and `.devin/` configuration and hooks.
export async function devinCliFiles(context: ScanContext): Promise<Files> {
  const user = devinConfigDir(context);
  const home = join(context.home, '.devin');
  const levels = await workspaceDirs(context);
  const project = ['config.json', 'config.local.json', 'hooks.v1.json'];
  return {
    config: [
      ...located('user', join(user, 'config.json'), join(user, 'mcp_config.json')),
      ...levels.flatMap(dir => located('project', ...project.map(name => join(dir, '.devin', name)))),
    ],
    plain: located('user', ...[...INSTRUCTIONS, '.windsurfrules'].map(name => join(user, name)), join(home, 'global_rules.md')),
    rules: located('user', join(home, 'rules')),
    skills: located('user', join(user, 'skills')),
  };
}

// Devin Desktop's own files: each channel's MCP servers and skills, and the project's older Windsurf files. When a
// folder has both `.devin/global_rules.md` and `.windsurf/global_rules.md`, Devin loads only the first.
export async function devinDesktopFiles(context: ScanContext): Promise<Files> {
  const channels = codeiumChannels(context);
  const levels = await workspaceDirs(context);
  return {
    config: located('user', ...channels.map(dir => join(dir, 'mcp_config.json'))),
    plain: levels.flatMap(dir => located('project', join(dir, '.windsurfrules'), join(dir, '.windsurf', 'global_rules.md'))),
    rules: located('project', ...levels.map(dir => join(dir, '.windsurf', 'rules'))),
    skills: [
      ...located('user', ...channels.map(dir => join(dir, 'skills'))),
      ...located('project', ...levels.map(dir => join(dir, '.windsurf', 'skills'))),
    ],
  };
}

// Files that show neither product on their own: project `.devin/` MCP servers, skills and rules, instructions, and the
// administrator's login and proxy settings.
export async function devinCommonFiles(context: ScanContext): Promise<Files> {
  const levels = await workspaceDirs(context);
  // In the home folder these are the user's own rules, which the CLI's files already hold.
  const projects = levels.filter(dir => dir !== context.home);
  const [system] = devinSystemDirs(context);
  return {
    config: [
      ...levels.flatMap(dir => located('project', ...['mcp_config.json', 'mcp_config.local.json'].map(name => join(dir, '.devin', name)))),
      ...(system ? located('system', join(system, 'system.json')) : []),
    ],
    plain: [
      ...located('project', ...projects.map(dir => join(dir, '.devin', 'global_rules.md'))),
      ...levels.flatMap(dir => located('project', ...INSTRUCTIONS.map(name => join(dir, name)))),
    ],
    rules: located('project', ...projects.map(dir => join(dir, '.devin', 'rules'))),
    skills: located('project', ...levels.map(dir => join(dir, '.devin', 'skills'))),
  };
}

export const mergeFiles = (...groups: Files[]): Files => ({
  config: groups.flatMap(group => group.config),
  plain: groups.flatMap(group => group.plain),
  rules: groups.flatMap(group => group.rules),
  skills: groups.flatMap(group => group.skills),
});
