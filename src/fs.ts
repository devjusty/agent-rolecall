import { constants } from 'node:fs';
import { access, lstat, stat as followStat, readFile, readdir, readlink } from 'node:fs/promises';
import { delimiter, join, dirname, resolve } from 'node:path';
import type { Basis, Evidence, ReadResult, ReadonlyFs, Tool } from './model.js';

const MAX_FILE_BYTES = 1024 * 1024;
const MAX_ENTRIES = 256;

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ENOTDIR';
}

const basisOrder: Basis[] = ['executable', 'package', 'extension', 'config', 'instructions', 'skills', 'plugins', 'hooks', 'rules', 'data'];

// Distinct kinds of evidence a tool rests on, in a fixed order. Evidence without a role falls back to its kind.
export function evidenceBasis(evidence: Evidence[]): Basis[] {
  const found = new Set(evidence.map(item => item.role ?? (item.kind === 'directory' ? 'data' : item.kind)));
  return basisOrder.filter(item => found.has(item));
}

export function installationStatus(evidence: Evidence[]): Tool['status'] {
  return evidence.some(item => ['executable', 'extension', 'package'].includes(item.kind)) ? 'installed' : 'footprint';
}

export function createReadonlyFs(): ReadonlyFs {
  async function hasSymlinkAncestor(path: string): Promise<boolean> {
    let current = resolve(path);
    for (;;) {
      try { if ((await lstat(current)).isSymbolicLink()) return true; }
      catch (error) { if (!missing(error)) return true; }
      const parent = dirname(current);
      if (parent === current) return false;
      current = parent;
    }
  }
  const stat: ReadonlyFs['stat'] = async path => {
    try {
      if (await hasSymlinkAncestor(path)) return {};
      const info = await lstat(path);
      if (info.isSymbolicLink()) return {};
      if (info.isFile()) return { value: 'file' };
      if (info.isDirectory()) return { value: 'directory' };
      return {};
    } catch (error) { return missing(error) ? {} : { error: 'unreadable' }; }
  };
  // Early result for list()/links() when `path` is not a readable directory; undefined means it is one.
  async function notDirectory(path: string): Promise<ReadResult<never> | undefined> {
    const info = await stat(path);
    if (info.error) return { error: info.error };
    if (info.value === undefined) return {};
    return info.value === 'directory' ? undefined : { error: 'unreadable' };
  }
  return {
    stat,
    async readText(path) {
      const info = await stat(path);
      if (info.error) return { error: info.error };
      if (info.value === undefined) return {};
      if (info.value !== 'file') return { error: 'unreadable' };
      try {
        if ((await lstat(path)).size > MAX_FILE_BYTES) return { error: 'too-large' };
        const file = await readFile(path);
        return file.byteLength > MAX_FILE_BYTES ? { error: 'too-large' } : { value: file.toString('utf8') };
      } catch (error) { return missing(error) ? {} : { error: 'unreadable' }; }
    },
    async list(path) {
      const early = await notDirectory(path);
      if (early) return early;
      try {
        const names = (await readdir(path)).sort().slice(0, MAX_ENTRIES);
        const valid: string[] = [];
        for (const name of names) if ((await stat(join(path, name))).value) valid.push(name);
        return { value: valid };
      } catch (error) { return missing(error) ? {} : { error: 'unreadable' }; }
    },
    async links(path) {
      const early = await notDirectory(path);
      if (early) return early;
      try {
        const found: { name: string; target: string }[] = [];
        for (const name of (await readdir(path)).sort().slice(0, MAX_ENTRIES)) {
          const entry = join(path, name);
          if ((await lstat(entry)).isSymbolicLink()) found.push({ name, target: await readlink(entry) });
        }
        return { value: found };
      } catch (error) { return missing(error) ? {} : { error: 'unreadable' }; }
    },
    async findOnPath(name, context) {
      const windows = context.platform === 'win32';
      const paths = (context.env.PATH || context.env.Path || '').split(windows ? ';' : delimiter)
        .map(path => windows ? path.replace(/^"(.*)"$/, '$1') : path).filter(Boolean).slice(0, 256);
      const extensions = windows ? (context.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
      const found: string[] = [];
      for (const directory of paths) {
        for (const extension of extensions) {
          for (const suffix of windows ? [...new Set([extension, extension.toUpperCase(), extension.toLowerCase()])] : [extension]) {
          const candidate = join(directory, `${name}${suffix}`);
          try { if (!(await followStat(candidate)).isFile()) continue; }
          catch { continue; }
          if (!windows) {
            try { await access(candidate, constants.X_OK); } catch { continue; }
          }
          if (!found.includes(candidate)) found.push(candidate);
          }
        }
      }
      return found;
    },
  };
}
