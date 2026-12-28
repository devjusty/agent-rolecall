import { dirname, join, resolve, sep } from 'node:path';
import type { Component, Evidence, ScanContext } from '../model.js';
import type { Located, Sink, SkillRule } from './sink.js';

type Status = NonNullable<Component['status']>;
type SkillCheck = { manifest: string; status: Status };

// Adds skills found in the sub-directories of `path` (skills, or containers of skills); true when any were found.
async function scanChildren(context: ScanContext, sink: Sink, path: string, source: Evidence, depth: number): Promise<boolean> {
  let any = false;
  for (const child of (await context.fs.list(path)).value || []) {
    const childPath = join(path, child);
    if ((await context.fs.stat(childPath)).value !== 'directory') continue;
    const result = await findSkills(context, sink, childPath, source, depth);
    if (result !== 'container' && result.status !== 'present') continue;
    if (result !== 'container') {
      sink.components.push({ kind: 'skill', name: child, source, referencedPath: result.manifest, status: 'present' });
    }
    any = true;
  }
  return any;
}

// Returns the dir's own SKILL.md status, or 'container' after adding skills found beneath it.
async function findSkills(
  context: ScanContext,
  sink: Sink,
  path: string,
  source: Evidence,
  depth: number,
): Promise<SkillCheck | 'container'> {
  const manifest = join(path, 'SKILL.md');
  const own = await context.fs.stat(manifest);
  if (own.value === 'file') return { manifest, status: 'present' };
  const miss: SkillCheck = { manifest, status: own.error ? 'unverified' : 'missing' };
  if (depth === 0) return miss;
  return (await scanChildren(context, sink, path, source, depth - 1)) ? 'container' : miss;
}

// One directory entry of a skills dir: a skill (dir with SKILL.md) or a container (synced/<uuid>/<skill>, .system/<skill>).
export async function addSkillEntry(context: ScanContext, sink: Sink, path: string, entry: string, source: Evidence): Promise<void> {
  const result = await findSkills(context, sink, path, source, 3);
  if (result !== 'container') {
    if (entry.startsWith('.') && result.status !== 'present') return;
    sink.components.push({ kind: 'skill', name: entry, source, referencedPath: result.manifest, status: result.status });
  }
  sink.capabilities.add('skills');
}

// Whether `target`, or a folder between it and `root`, is itself a link (a chain, or npm's and pnpm's package links).
async function crossesLink(context: ScanContext, target: string, root: string): Promise<boolean> {
  for (let path = target; path === root || path.startsWith(root + sep); path = dirname(path)) {
    if ((await context.fs.readLink(path)).value !== undefined) return true;
  }
  return false;
}

async function linkStatus(context: ScanContext, target: string, manifest: string, root: string): Promise<Status> {
  if ((await context.fs.stat(target)).value === 'directory') {
    const result = await context.fs.stat(manifest);
    return result.value === 'file' ? 'present' : result.error ? 'unverified' : 'missing';
  }
  // A target behind another link cannot be verified without following it.
  return (await crossesLink(context, target, root)) ? 'unverified' : 'missing';
}

// Package that owns a link target, read from the path text only: the segment after the last `node_modules`
// (npm and Yarn globals, pnpm's store and `.pnpm` layouts). The target itself is never opened.
const PACKAGE_IN_PATH = /[\\/]node_modules[\\/]((?:@[\w.-]+[\\/])?[\w.-]+)(?=[\\/]|$)/g;

function owningPackage(target: string): string | undefined {
  const last = [...target.matchAll(PACKAGE_IN_PATH)].at(-1)?.[1];
  return last?.replace('\\', '/');
}

function outsideRootsMessage(target: string): string {
  const owner = owningPackage(target);
  return owner
    ? `Skill link points into the ${owner} package, outside known skill directories`
    : 'Skill link points outside known skill directories';
}

// Names are compared with the skill's folder name, because SKILL.md is never read.
const matchesRule = (skill: Component, rule: SkillRule): boolean =>
  'name' in rule ? skill.name === rule.name : skill.referencedPath === rule.path;

// Marks the skills turned off by the sink's rules; a later rule overrides an earlier one.
export function applySkillRules(sink: Sink): void {
  for (const skill of sink.components.filter(component => component.kind === 'skill')) {
    const last = sink.skillRules?.filter(rule => matchesRule(skill, rule)).at(-1);
    if (last?.enabled === false) skill.disabled = true;
  }
}

// Symlinked skills (e.g. ~/.claude/skills/x -> ../../.agents/skills/x). Links are never followed or read:
// the raw target is resolved textually and only trusted inside known skill roots.
export async function addLinkedSkills(
  context: ScanContext,
  sink: Sink,
  id: string,
  directory: Located,
  source: Evidence,
  roots: string[],
): Promise<void> {
  for (const link of (await context.fs.links(directory.path)).value || []) {
    if (link.name.startsWith('.')) continue;
    const path = join(directory.path, link.name);
    const target = resolve(dirname(path), link.target);
    const manifest = join(target, 'SKILL.md');
    let status: Status = 'unverified';
    const root = roots.find(folder => target === folder || target.startsWith(folder + sep));
    if (root) status = await linkStatus(context, target, manifest, root);
    else
      sink.findings.push({
        code: 'skill-link-outside-roots',
        kinds: ['skill'],
        severity: 'info',
        message: outsideRootsMessage(target),
        path,
        toolId: id,
      });
    sink.components.push({ kind: 'skill', name: link.name, source, referencedPath: manifest, status, linkTarget: target });
    sink.capabilities.add('skills');
  }
}
