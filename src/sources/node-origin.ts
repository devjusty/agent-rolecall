import { basename, dirname, isAbsolute, join, resolve, win32 } from 'node:path';
import { pathDirectories } from '../fs.js';
import type { ScanContext } from '../model.js';

const MAX_LINK_HOPS = 2;

// Folders on PATH, looked up by path: resolved, and case-insensitive on Windows, where `C:\Users\A` and `c:\users\a`
// name the same folder.
export type OnPath = { has(path: string): boolean };

// PATH entries, plus the Node.js install folders whose global bin folder is on PATH; undefined when PATH is empty.
// nvm, fnm and mise put `<install>/bin` on PATH (on Windows `<install>` itself). Others put a link there that names the
// active install: fnm's `fnm_multishells/<id>` (through `aliases/<name>` at times), nvm-windows' `NVM_SYMLINK` and its
// v2 `.nodejs` folder. A link may also name a `bin` folder, which counts for its install. Link targets are read as
// text, at most two hops, and never opened.
export async function installsOnPath(context: ScanContext): Promise<OnPath | undefined> {
  const directories = pathDirectories(context, context.platform === 'win32');
  if (!directories.length) return undefined;
  const key = (path: string) => (context.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path));
  const found = new Set<string>();
  // Unix tools put `<install>/bin` on PATH; on Windows the install folder holds `node.exe` and goes on PATH itself.
  const add = (path: string) => {
    found.add(key(path));
    if (basename(path).toLowerCase() === 'bin') found.add(key(dirname(path)));
  };
  for (const directory of directories) {
    add(directory);
    for (const target of await linkTargets(context, directory)) add(target);
    if (basename(directory).toLowerCase() === 'bin') {
      for (const target of await linkTargets(context, dirname(directory))) add(target);
    }
  }
  return { has: path => found.has(key(path)) };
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
