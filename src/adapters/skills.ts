import { basename, dirname, join, resolve, sep } from 'node:path';
import type { Component, Evidence, ScanContext } from '../model.js';
import type { Located, Sink } from './sink.js';

type Status = NonNullable<Component['status']>;
type SkillCheck = { manifest: string; status: Status };

// Returns the dir's own SKILL.md status, or 'container' after adding skills found beneath it.
async function findSkills(context: ScanContext, sink: Sink, path: string, source: Evidence, depth: number): Promise<SkillCheck | 'container'> {
  const manifest = join(path, 'SKILL.md');
  const own = await context.fs.stat(manifest);
  if (own.value === 'file') return { manifest, status: 'present' };
  const miss: SkillCheck = { manifest, status: own.error ? 'unverified' : 'missing' };
  if (depth === 0) return miss;
  let any = false;
  for (const child of (await context.fs.list(path)).value || []) {
    const childPath = join(path, child);
    if ((await context.fs.stat(childPath)).value !== 'directory') continue;
    const result = await findSkills(context, sink, childPath, source, depth - 1);
    if (result === 'container') { any = true; continue; }
    if (result.status !== 'present') continue;
    sink.components.push({ kind: 'skill', name: child, source, referencedPath: result.manifest, status: 'present' });
    any = true;
  }
  return any ? 'container' : miss;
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

async function linkStatus(context: ScanContext, target: string, manifest: string): Promise<Status> {
  if ((await context.fs.stat(target)).value === 'directory') {
    const result = await context.fs.stat(manifest);
    return result.value === 'file' ? 'present' : result.error ? 'unverified' : 'missing';
  }
  // A target that is itself a link (chain) cannot be verified without following it.
  const chained = (await context.fs.links(dirname(target))).value?.some(item => item.name === basename(target));
  return chained ? 'unverified' : 'missing';
}

// Symlinked skills (e.g. ~/.claude/skills/x -> ../../.agents/skills/x). Links are never followed or read:
// the raw target is resolved textually and only trusted inside known skill roots.
export async function addLinkedSkills(context: ScanContext, sink: Sink, id: string, directory: Located, source: Evidence,
  roots: string[]): Promise<void> {
  for (const link of (await context.fs.links(directory.path)).value || []) {
    if (link.name.startsWith('.')) continue;
    const path = join(directory.path, link.name);
    const target = resolve(dirname(path), link.target);
    const manifest = join(target, 'SKILL.md');
    let status: Status = 'unverified';
    if (roots.some(root => target === root || target.startsWith(root + sep))) status = await linkStatus(context, target, manifest);
    else sink.findings.push({ code: 'skill-link-outside-roots', severity: 'info', message: 'Skill link points outside known skill directories', path, toolId: id });
    sink.components.push({ kind: 'skill', name: link.name, source, referencedPath: manifest, status, linkTarget: target });
    sink.capabilities.add('skills');
  }
}
