import { basename, join, resolve } from 'node:path';
import type { AdapterFinding, ScanContext } from '../model.js';
import { launcherTarget, withNativeVersion } from './native-install.js';
import { agentAdapter, workspaceDirs } from './shared.js';
import type { Located } from './sink.js';

const userDir = ({ env, home }: ScanContext): string => env.GROK_HOME || join(home, '.grok');

// Hook files are read for their event names. Scripts beside them are not hooks.
async function hookFiles({ fs }: ScanContext, folders: Located[]): Promise<{ files: Located[]; findings: AdapterFinding[] }> {
  const files: Located[] = [];
  const findings: AdapterFinding[] = [];
  for (const { path, scope } of folders) {
    const listed = await fs.list(path);
    if (listed.error) {
      const message = 'hook directory cannot be read';
      findings.push({ code: 'unreadable-directory', severity: 'warning', message, path, toolId: 'grok', kinds: ['hook'] });
    }
    const names = (listed.value ?? []).filter(name => name.endsWith('.json'));
    files.push(...names.map(name => ({ path: join(path, name), scope })));
  }
  return { files, findings };
}

// xAI's `grok` terminal tool. Since Cursor's rename (2026-11-30) the Grok Build desktop app also writes to ~/.grok
// (build-desktop/, agent-host-daemon/); those folders are the desktop app's evidence (cursor.ts), not this tool's.
const agent = agentAdapter('grok', 'Grok Build CLI', async context => {
  const user = userDir(context);
  const levels = await workspaceDirs(context);
  const project = (...parts: string[]): Located[] => levels.map(dir => ({ path: join(dir, ...parts), scope: 'project' as const }));
  const folders: Located[] = [{ path: user, scope: 'user' }, ...project('.grok').filter(item => item.path !== resolve(user))];
  const inEach = (name: string): Located[] => folders.map(({ path, scope }) => ({ path: join(path, name), scope }));
  const hooks = await hookFiles(context, inEach('hooks'));
  // An administrator's folder; Windows has none.
  const system: Located[] = context.platform === 'win32' ? [] : [{ path: '/etc/grok', scope: 'system' }];
  const managed = [folders[0], ...system].flatMap(({ path, scope }) =>
    ['managed_config.toml', 'requirements.toml'].map(name => ({ path: join(path, name), scope })),
  );
  // Grok also accepts `Agents.md` and `Claude.md`, which are the same files on a case-insensitive disk.
  const instructions = ['AGENTS.md', 'AGENT.md', 'CLAUDE.md', 'CLAUDE.local.md'];
  const programs = ['grok', 'agent-host'];
  return {
    executable: 'grok',
    executableDirs: [
      { path: join(context.home, '.local', 'bin'), names: programs },
      { path: join(user, 'bin'), names: programs },
    ],
    findings: hooks.findings,
    config: [...inEach('config.toml'), ...managed, ...hooks.files],
    plain: instructions.map(name => ({ path: join(user, name), scope: 'user' })),
    skills: inEach('skills'),
    plugins: inEach('plugins'),
    rules: inEach('rules'),
    // Claude- and Cursor-compatible MCP files, and instructions, that Grok Build also reads.
    shared: {
      config: [
        { path: join(context.home, '.claude.json'), scope: 'user' },
        { path: join(context.home, '.cursor', 'mcp.json'), scope: 'user' },
        ...project('.cursor', 'mcp.json'),
        ...project('.mcp.json'),
      ],
      plain: instructions.flatMap(name => project(name)),
    },
  };
});

// xAI's installers link `grok` to downloads/<program>-<version>-<platform>, through `agent-host` in the unified build.
async function installedVersion(context: ScanContext): Promise<string | undefined> {
  const user = resolve(userDir(context));
  const target = await launcherTarget(context, join(user, 'bin', 'grok'), 2);
  if (!target || resolve(target, '..') !== join(user, 'downloads')) return undefined;
  const version = /^(?:agent-host|grok)-(\d[\w.+-]{0,63})-(?:linux|macos)-(?:x86_64|aarch64)$/.exec(basename(target))?.[1];
  return version && (await context.fs.stat(target)).value ? version : undefined;
}

export const grokAdapter = withNativeVersion(agent, installedVersion);
