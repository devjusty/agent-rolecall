import { basename, dirname, isAbsolute, join, resolve, win32 } from 'node:path';
import { pathDirectories } from '../fs.js';
import type { ScanContext } from '../model.js';

const MAX_LINK_HOPS = 2;

// PATH entries, plus the Node.js install folders whose global bin folder is on PATH; undefined when PATH is empty.
// nvm, fnm and mise put `<install>/bin` on PATH (on Windows `<install>` itself). Others put a link there that names the
// active install: fnm's `fnm_multishells/<id>` (through `aliases/<name>` at times), nvm-windows' `NVM_SYMLINK` and its
// v2 `.nodejs` folder. Link targets are read as text, at most two hops, and never opened.
export async function installsOnPath(context: ScanContext): Promise<Set<string> | undefined> {
  const directories = pathDirectories(context, context.platform === 'win32');
  if (!directories.length) return undefined;
  const found = new Set<string>();
  for (const directory of directories) {
    // Unix tools put `<install>/bin` on PATH; on Windows the install folder holds `node.exe` and goes on PATH itself.
    const installs = basename(directory) === 'bin' ? [directory, dirname(directory)] : [directory];
    for (const install of installs) {
      found.add(resolve(install));
      for (const target of await linkTargets(context, install)) found.add(resolve(target));
    }
  }
  return found;
}

// The chain of link targets starting at `path`, empty when `path` is not a link.
async function linkTargets(context: ScanContext, path: string): Promise<string[]> {
  const targets: string[] = [];
  let current = path;
  for (let hop = 0; hop < MAX_LINK_HOPS; hop++) {
    const target = (await context.fs.readLink(current)).value;
    if (target === undefined) break;
    const absolute = context.platform === 'win32' ? win32.isAbsolute(target) : isAbsolute(target);
    current = absolute ? target : join(dirname(current), target);
    targets.push(current);
  }
  return targets;
}
