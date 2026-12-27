import { basename, dirname, isAbsolute, join } from 'node:path';
import type { AdapterFinding, ScanContext } from '../model.js';
import { launcherTarget, versionsFolderInstall, withNativeVersion } from './native-install.js';
import { agentAdapter, workspaceDirs } from './shared.js';

// The folder of cli-config.json. The overrides move only that file: mcp.json and projects/ stay in ~/.cursor.
function configDir({ env, home }: ScanContext): string {
  if (env.CURSOR_CONFIG_DIR && isAbsolute(env.CURSOR_CONFIG_DIR)) return env.CURSOR_CONFIG_DIR;
  if (env.XDG_CONFIG_HOME && isAbsolute(env.XDG_CONFIG_HOME)) return join(env.XDG_CONFIG_HOME, 'cursor');
  return join(home, '.cursor');
}

// MCP servers turned off with `cursor-agent mcp disable`: a list of names in ~/.cursor/projects/<project>/, where
// <project> is the repository root's path with every run of other characters than letters and digits as one `-`.
// Seen on a real install (2026.12.23); it is undocumented.
async function disabledServers({ fs, home }: ScanContext, root: string): Promise<{ names: string[]; findings: AdapterFinding[] }> {
  const project = root.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const path = join(home, '.cursor', 'projects', project, 'mcp-disabled.json');
  const text = await fs.readText(path);
  const problem = (code: string, message: string) => ({
    names: [],
    findings: [{ code, severity: 'warning' as const, message, path, toolId: 'cursor-agent', kinds: ['mcp' as const] }],
  });
  if (text.error) return problem('unreadable-config', 'Configuration cannot be read');
  if (!text.value) return { names: [], findings: [] };
  try {
    const names: unknown = JSON.parse(text.value);
    if (Array.isArray(names)) return { names: names.filter(name => typeof name === 'string'), findings: [] };
  } catch {
    // Reported below, like a list of another shape.
  }
  return problem('malformed-config', 'Configuration is malformed');
}

// The Cursor terminal agent (`cursor-agent`, also installed as `agent`), now part of Grok Build. The bare `agent`
// name is too generic to check. Its own files are the CLI config; the MCP files are the desktop app's, read as shared.
const agent = agentAdapter('cursor-agent', 'Grok Build Agent CLI (formerly Cursor CLI)', async context => {
  const levels = await workspaceDirs(context);
  const root = levels.at(-1) ?? context.cwd;
  const disabled = await disabledServers(context, root);
  // The unified Grok Build installer links this name to its own program, which is the Grok Build CLI (grok.ts).
  const launcher = join(context.home, '.local', 'bin', 'cursor-agent');
  const target = await launcherTarget(context, launcher);
  return {
    executable: 'cursor-agent',
    executableDirs: [{ path: dirname(launcher), names: ['cursor-agent'] }],
    skipExecutables: target && basename(target) === 'agent-host' ? [launcher] : [],
    findings: disabled.findings,
    offServers: disabled.names,
    config: [
      { path: join(configDir(context), 'cli-config.json'), scope: 'user' },
      ...levels.map(dir => ({ path: join(dir, '.cursor', 'cli.json'), scope: 'project' as const })),
    ],
    shared: {
      config: [
        { path: join(context.home, '.cursor', 'mcp.json'), scope: 'user' },
        // Only the repository root's file is read, also from a subfolder that has its own.
        { path: join(root, '.cursor', 'mcp.json'), scope: 'project' },
      ],
    },
  };
});

export const cursorAgentAdapter = withNativeVersion(agent, context => versionsFolderInstall(context, 'cursor-agent', 'cursor-agent'));
