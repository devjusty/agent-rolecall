import { dirname, isAbsolute, join, win32 } from 'node:path';
import type { ScanContext } from './model.js';

const MAX_LINK_HOPS = 2;

// The chain of link targets starting at `path`, empty when `path` is not a link.
export async function linkTargets(context: ScanContext, path: string): Promise<string[]> {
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
