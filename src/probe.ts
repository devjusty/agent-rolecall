import { execFile as nodeExecFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { MetadataProbe } from './model.js';

const exec = promisify(nodeExecFile);
const commands = {
  homebrew: ['brew', 'info', '--json=v2', '--installed'],
  npm: ['npm', 'ls', '--global', '--depth=0', '--json'],
  pnpm: ['pnpm', 'list', '--global', '--depth=0', '--json'],
} as const;
type Runner = (file: string, args: string[], options: {
  shell: false; timeout: number; maxBuffer: number; env: NodeJS.ProcessEnv;
}) => Promise<{ stdout: string }>;

export function createMetadataProbe(env: NodeJS.ProcessEnv, runner: Runner = exec): MetadataProbe {
  return {
    async run(source) {
      const [file, ...args] = commands[source];
      try {
        const { stdout } = await runner(file, args, {
          shell: false, timeout: 5000, maxBuffer: 2 * 1024 * 1024,
          env: { ...env, HOMEBREW_NO_AUTO_UPDATE: '1', HOMEBREW_NO_GITHUB_API: '1',
            HOMEBREW_NO_ANALYTICS: '1', npm_config_offline: 'true', npm_config_update_notifier: 'false' },
        });
        return { stdout };
      } catch {
        return { stdout: '', error: 'unavailable' };
      }
    },
  };
}
