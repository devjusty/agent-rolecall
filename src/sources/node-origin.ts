import { basename, dirname, resolve } from 'node:path';
import { pathDirectories } from '../fs.js';
import type { ScanContext } from '../model.js';

// PATH entries, plus the Node.js install folders whose global bin folder is on PATH; undefined when PATH is empty.
// nvm, fnm and mise put `<install>/bin` on PATH directly (mise on Windows: `<install>` itself); fnm shells put `fnm_multishells/<id>/bin` there, where `<id>`
// links to an install folder or to `aliases/<name>`, which links to one. Link targets are read as text, never opened.
export async function installsOnPath(context: ScanContext): Promise<Set<string> | undefined> {
  const directories = pathDirectories(context, context.platform === 'win32');
  if (!directories.length) return undefined;
  const found = new Set<string>();
  for (const directory of directories) {
    found.add(resolve(directory));
    if (basename(directory) !== 'bin') continue;
    const install = resolve(dirname(directory));
    found.add(install);
    if (basename(dirname(install)) !== 'fnm_multishells') continue;
    const target = await linkTarget(context, install);
    if (!target) continue;
    const resolved = basename(dirname(target)) === 'aliases' ? await linkTarget(context, target) : target;
    if (resolved) found.add(resolved);
  }
  return found;
}

async function linkTarget(context: ScanContext, path: string): Promise<string | undefined> {
  const target = (await context.fs.readLink(path)).value;
  return target === undefined ? undefined : resolve(dirname(path), target);
}
