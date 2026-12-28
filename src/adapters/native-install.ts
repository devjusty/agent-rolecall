import { basename, dirname, join, resolve } from 'node:path';
import type { Adapter, ScanContext } from '../model.js';

// Where the launcher link at `path` points, following at most `hops` links. Only the links' text is read.
export async function launcherTarget({ fs }: Pick<ScanContext, 'fs'>, path: string, hops = 1): Promise<string | undefined> {
  const link = (await fs.readLink(path)).value;
  if (!link) return undefined;
  const target = resolve(dirname(path), link);
  return hops > 1 ? ((await launcherTarget({ fs }, target, hops - 1)) ?? target) : target;
}

export const isVersion = (name: string): boolean => /^\d[\w.+-]{0,63}$/.test(name);

// The version of a program installed as `versions/<version>` or `versions/<version>/<program>`, from its launcher link in
// ~/.local/bin. On Windows the launcher is a copy, so there the version is not known.
export async function versionsFolderInstall(context: ScanContext, app: string, program = ''): Promise<string | undefined> {
  const target = await launcherTarget(context, join(context.home, '.local', 'bin', program || app));
  if (!target) return undefined;
  const versioned = program ? dirname(target) : target;
  const version = basename(versioned);
  const expected = join(context.home, '.local', 'share', app, 'versions', version, program);
  return target === expected && isVersion(version) && (await context.fs.stat(target)).value ? version : undefined;
}

// Adds the version `findVersion` returns to the adapter's tool, as installed by `source` (by default the tool's own installer).
export function withNativeVersion(
  agent: Adapter,
  findVersion: (context: ScanContext) => Promise<string | undefined>,
  source = 'native-installer',
): Adapter {
  return {
    id: agent.id,
    async scan(context) {
      const [result, version] = await Promise.all([agent.scan(context), findVersion(context)]);
      if (!version) return result;
      return { ...result, tools: result.tools.map(tool => ({ ...tool, version, installSources: [source] })) };
    },
  };
}
