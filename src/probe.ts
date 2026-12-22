import { execFile as nodeExecFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, realpath, stat } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import type { MetadataProbe } from './model.js';

const exec = promisify(nodeExecFile);
const commands = {
  homebrew: ['brew', 'info', '--json=v2', '--installed'],
  npm: ['npm', 'ls', '--global', '--depth=0', '--json'],
  pnpm: ['pnpm', 'list', '--global', '--depth=0', '--json'],
  // biome-ignore lint/suspicious/noTemplateCurlyInString: dpkg-query format, not a JS template
  dpkg: ['dpkg-query', '-W', '-f=${Package}\\t${Version}\\t${db:Status-Abbrev}\\n'],
  rpm: ['rpm', '-qa', '--qf', '%{NAME}\\t%{VERSION}-%{RELEASE}\\n'],
} as const;
type Runner = (
  file: string,
  args: string[],
  options: {
    shell: false;
    timeout: number;
    maxBuffer: number;
    cwd: string;
    env: NodeJS.ProcessEnv;
  },
) => Promise<{ stdout: string }>;

// `brew info --json=v2 --installed` builds ~1.5 MB of JSON and takes 2-4s on a busy machine, so it
// gets more room than the other managers, whose listings are small and fast.
const mib = 1024 * 1024;
const limits = { timeout: 5000, maxBuffer: 2 * mib };
const sourceLimits: Partial<Record<keyof typeof commands, typeof limits>> = { homebrew: { timeout: 15_000, maxBuffer: 8 * mib } };

function failure(error: unknown): 'timeout' | 'too-large' | 'unavailable' {
  const { killed, signal, code } = (error || {}) as { killed?: boolean; signal?: string; code?: string };
  if (code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return 'too-large';
  if (killed && signal === 'SIGTERM') return 'timeout';
  return 'unavailable';
}

const trustedDirectories = ['/usr/bin', '/bin', '/usr/local/bin', '/opt/homebrew/bin', '/home/linuxbrew/.linuxbrew/bin'];
type Manager = keyof typeof commands;
async function resolveManager(source: Manager): Promise<string | undefined> {
  if (process.platform === 'win32') return undefined;
  const name = commands[source][0];
  for (const directory of trustedDirectories) {
    const path = join(directory, name);
    try {
      await access(path, constants.X_OK);
      if (!(await stat(path)).isFile()) continue;
      const target = await realpath(path);
      if (target.toLowerCase().includes('corepack')) continue;
      if (
        !trustedDirectories.some(root => {
          const prefix = root.endsWith('/bin') ? root.slice(0, -4) : root;
          const rel = relative(prefix, target);
          return rel !== '..' && !rel.startsWith('../') && !rel.startsWith('..\\') && !rel.startsWith('/');
        })
      )
        continue;
      return path;
    } catch {
      /* missing or unsafe manager */
    }
  }
  return undefined;
}

export function createMetadataProbe(
  env: NodeJS.ProcessEnv,
  runner: Runner = exec,
  resolver: (source: Manager) => Promise<string | undefined> = resolveManager,
): MetadataProbe {
  return {
    async run(source) {
      const [, ...args] = commands[source];
      try {
        const file = await resolver(source);
        if (!file) return { stdout: '', error: 'not-found' };
        const managerDir = dirname(file);
        const probePath = [managerDir, ...trustedDirectories.filter(dir => dir !== managerDir)].join(':');
        const { stdout } = await runner(file, args, {
          shell: false,
          ...(sourceLimits[source] || limits),
          cwd: '/',
          env: {
            PATH: probePath,
            HOME: env.HOME,
            HOMEBREW_NO_AUTO_UPDATE: '1',
            HOMEBREW_NO_GITHUB_API: '1',
            HOMEBREW_NO_ANALYTICS: '1',
            npm_config_offline: 'true',
            npm_config_update_notifier: 'false',
            npm_config_userconfig: '/.agent-rolecall-no-npm-userconfig',
            npm_config_globalconfig: '/.agent-rolecall-no-npm-globalconfig',
            pnpm_config_offline: 'true',
            pnpm_config_userconfig: '/.agent-rolecall-no-pnpm-userconfig',
            pnpm_config_globalconfig: '/.agent-rolecall-no-pnpm-globalconfig',
            COREPACK_ENABLE_NETWORK: '0',
            COREPACK_ENABLE_PROJECT_SPEC: '0',
            COREPACK_ENV_FILE: '0',
            COREPACK_DEFAULT_TO_LATEST: '0',
            CI: '1',
          },
        });
        return { stdout };
      } catch (error) {
        return { stdout: '', error: failure(error) };
      }
    },
  };
}
