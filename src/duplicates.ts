import { dirname } from 'node:path';
import type { AdapterFinding, Tool } from './model.js';

const MAX_NAMES = 10;

const joined = (names: string[]): string => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

// What `audit()` knows besides the tool itself: the versions its install sources gave, and the folders on PATH, in order.
type Facts = { versions: Set<string>; pathDirs: string[] };

// A version's leading number: package managers add their own revision to it (`1.2.3_1`, `1.2.3-1`).
const release = (version: string): string => /^v?(\d+(?:\.\d+)*)/.exec(version)?.[1] ?? version;

function duplicateInstall(tool: Tool, { versions, pathDirs }: Facts): AdapterFinding[] {
  if (tool.installSources.length < 2) return [];
  const launchers = tool.evidence.filter(item => item.kind === 'executable').map(item => item.path);
  const first = pathDirs.flatMap(dir => launchers.filter(path => dirname(path) === dir))[0];
  const differ = new Set([...versions].map(release)).size > 1 ? ', in different versions' : '';
  const message = `Installed with ${joined(tool.installSources)}${differ}${first ? '; this launcher comes first on PATH' : ''}`;
  return [{ code: 'duplicate-install', severity: 'info', message, toolId: tool.id, ...(first && { path: first }) }];
}

// Groups `items` by `name`, keeping the distinct values of `value`; returns only names with more than one.
function repeated<T>(items: T[], name: (item: T) => string, value: (item: T) => string): [string, string[]][] {
  const groups = new Map<string, Set<string>>();
  for (const item of items) groups.set(name(item), (groups.get(name(item)) ?? new Set()).add(value(item)));
  return [...groups].filter(([, values]) => values.size > 1).map(([key, values]) => [key, [...values].sort()]);
}

function duplicatePlugins(tool: Tool): AdapterFinding[] {
  const plugins = tool.components.filter(item => item.kind === 'plugin' && !item.disabled);
  // `name@source`; a scoped `@org/name` keeps its first `@`.
  const base = (name: string) => name.replace(/(?<=.)@.*$/, '');
  return repeated(
    plugins,
    item => base(item.name),
    item => item.name,
  ).map(([name, sources]) => ({
    code: 'duplicate-plugin',
    severity: 'info',
    message: `Plugin "${name}" is on from ${sources.length} sources: ${sources.join(', ')}`,
    toolId: tool.id,
    kinds: ['plugin'],
  }));
}

function duplicateSkills(tool: Tool): AdapterFinding[] {
  const skills = tool.components.filter(item => item.kind === 'skill' && !item.disabled && item.status !== 'missing');
  const names = repeated(
    skills,
    item => item.name,
    item => item.referencedPath ?? item.source.path,
  ).map(([name]) => name);
  if (!names.length) return [];
  const more = names.length > MAX_NAMES ? ` and ${names.length - MAX_NAMES} more` : '';
  const count = names.length === 1 ? '1 skill is' : `${names.length} skills are`;
  const message = `${count} in more than one folder: ${names.slice(0, MAX_NAMES).join(', ')}${more}`;
  return [{ code: 'duplicate-skill', severity: 'info', message, toolId: tool.id, kinds: ['skill'] }];
}

export function duplicateFindings(tool: Tool, facts: Facts): AdapterFinding[] {
  return [...duplicateInstall(tool, facts), ...duplicatePlugins(tool), ...duplicateSkills(tool)];
}
