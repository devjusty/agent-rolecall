import { constants } from 'node:fs';
import { access, stat as followStat, lstat, readdir, readFile, readlink, realpath } from 'node:fs/promises';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import type { Basis, Evidence, ReadonlyFs, ReadResult, ScanContext, Tool } from './model.js';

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

export function evidencePresence(evidence: Evidence[]): Pick<Tool, 'installed' | 'footprint'> {
  return {
    installed: evidence.some(item => ['executable', 'extension', 'package'].includes(item.kind)),
    footprint: evidence.some(item => ['config', 'directory'].includes(item.kind)),
  };
}

export function pathDirectories(context: Pick<ScanContext, 'env' | 'platform'>, windows: boolean): string[] {
  return (context.env.PATH || context.env.Path || '')
    .split(windows ? ';' : delimiter)
    .map(path => (windows ? path.replace(/^"(.*)"$/, '$1') : path))
    .filter(Boolean)
    .slice(0, 256);
}

// Candidate file-name suffixes: none on POSIX; PATHEXT in every case on Windows.
function pathSuffixes(context: Pick<ScanContext, 'env' | 'platform'>, windows: boolean): string[] {
  if (!windows) return [''];
  const extensions = (context.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  return extensions.flatMap(extension => [...new Set([extension, extension.toUpperCase(), extension.toLowerCase()])]);
}

// Every path a program `name` could have on PATH, each once.
function candidates(name: string, context: Pick<ScanContext, 'env' | 'platform'>): Set<string> {
  const windows = context.platform === 'win32';
  const suffixes = pathSuffixes(context, windows);
  return new Set(pathDirectories(context, windows).flatMap(directory => suffixes.map(suffix => join(directory, `${name}${suffix}`))));
}

// A symlink whose target, at the end of any chain, does not exist.
async function isDeadLink(path: string): Promise<boolean> {
  try {
    if (!(await lstat(path)).isSymbolicLink()) return false;
  } catch {
    return false;
  }
  try {
    await followStat(path);
    return false;
  } catch (error) {
    return missing(error);
  }
}

async function isRunnableFile(candidate: string, windows: boolean): Promise<boolean> {
  try {
    if (!(await followStat(candidate)).isFile()) return false;
    if (!windows) await access(candidate, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function createReadonlyFs(): ReadonlyFs {
  async function hasSymlinkAncestor(path: string): Promise<boolean> {
    let current = resolve(path);
    for (;;) {
      try {
        if ((await lstat(current)).isSymbolicLink()) return true;
      } catch (error) {
        if (!missing(error)) return true;
      }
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
    } catch (error) {
      return missing(error) ? {} : { error: 'unreadable' };
    }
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
      } catch (error) {
        return missing(error) ? {} : { error: 'unreadable' };
      }
    },
    async list(path) {
      const early = await notDirectory(path);
      if (early) return early;
      try {
        const names = (await readdir(path)).sort().slice(0, MAX_ENTRIES);
        const valid: string[] = [];
        for (const name of names) if ((await stat(join(path, name))).value) valid.push(name);
        return { value: valid };
      } catch (error) {
        return missing(error) ? {} : { error: 'unreadable' };
      }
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
      } catch (error) {
        return missing(error) ? {} : { error: 'unreadable' };
      }
    },
    async readLink(path) {
      try {
        if (await hasSymlinkAncestor(dirname(path))) return {};
        if (!(await lstat(path)).isSymbolicLink()) return {};
        return { value: await readlink(path) };
      } catch (error) {
        return missing(error) ? {} : { error: 'unreadable' };
      }
    },
    async deadLinks(name, context) {
      // Keyed by the real folder: PATH can hold a folder and a link to it, such as `/bin` and `/usr/bin`.
      const dead = new Map<string, string>();
      for (const candidate of candidates(name, context)) {
        if (!(await isDeadLink(candidate))) continue;
        const place = join(await realpath(dirname(candidate)).catch(() => dirname(candidate)), basename(candidate));
        const key = context.platform === 'win32' ? place.toLowerCase() : place;
        if (!dead.has(key)) dead.set(key, candidate);
      }
      return [...dead.values()];
    },
    async findOnPath(name, context) {
      const windows = context.platform === 'win32';
      const found = new Map<string, string>();
      for (const candidate of candidates(name, context)) {
        const key = windows ? candidate.toLowerCase() : candidate;
        if (!found.has(key) && (await isRunnableFile(candidate, windows))) found.set(key, candidate);
      }
      return [...found.values()];
    },
  };
}
