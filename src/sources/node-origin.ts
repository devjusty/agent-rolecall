import { basename, dirname, isAbsolute, join, resolve, win32 } from 'node:path';
import { pathDirectories } from '../fs.js';
import type { ScanContext } from '../model.js';

// PATH entries, plus the Node.js install folders whose global bin folder is on PATH; undefined when PATH is empty.
// nvm, fnm and mise put `<install>/bin` on PATH directly (on Windows `<install>` itself). fnm shells put
// `fnm_multishells/<id>/bin` there (on Windows `fnm_multishells/<id>`), where `<id>` links to an install folder or to
// `aliases/<name>`, which links to one. Link targets are read as text, never opened.
export async function installsOnPath(context: ScanContext): Promise<Set<string> | undefined> {
  const directories = pathDirectories(context, context.platform === 'win32');
  if (!directories.length) return undefined;
  const found = new Set<string>();
  for (const directory of directories) {
    // Unix tools put `<install>/bin` on PATH; on Windows the install folder holds `node.exe` and goes on PATH itself.
    const installs = basename(directory) === 'bin' ? [directory, dirname(directory)] : [directory];
    for (const install of installs) {
      found.add(resolve(install));
      const linked = await multishellTarget(context, install);
      if (linked) found.add(resolve(linked));
    }
  }
  return found;
}

// The install folder an fnm shell's `fnm_multishells/<id>` links to, directly or through `aliases/<name>`.
async function multishellTarget(context: ScanContext, path: string): Promise<string | undefined> {
  if (basename(dirname(path)) !== 'fnm_multishells') return undefined;
  const target = await linkTarget(context, path);
  if (!target || basename(dirname(target)) !== 'aliases') return target;
  return linkTarget(context, target);
}

async function linkTarget(context: ScanContext, path: string): Promise<string | undefined> {
  const target = (await context.fs.readLink(path)).value;
  if (target === undefined) return undefined;
  const absolute = context.platform === 'win32' ? win32.isAbsolute(target) : isAbsolute(target);
  return absolute ? target : join(dirname(path), target);
}
