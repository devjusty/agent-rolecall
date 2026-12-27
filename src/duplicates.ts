import { basename, join } from 'node:path';
import type { AdapterFinding, Tool } from './model.js';

const MAX_NAMES = 10;

const joined = (names: string[]): string => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

// What `audit()` knows besides the tool itself: the versions its install sources gave, and the folders on PATH, in order.
type Facts = { versions: Set<string>; pathDirs: string[] };

// A version without the revision a package manager adds to it (`1.2.3_1`, `1.2.3-1`), but with its prerelease (`1.2.3-beta.1`).
const release = (version: string): string => /^v?(\d+(?:\.\d+)*(?:-[a-z][\da-z.-]*)?)/i.exec(version)?.[1] ?? version;

function duplicateInstall(tool: Tool, { versions, pathDirs }: Facts): AdapterFinding[] {
  if (tool.installSources.length < 2) return [];
  const launchers = tool.evidence.filter(item => item.kind === 'executable').map(item => item.path);
  // `join` drops a trailing slash, as it did when the launcher was found.
  const first = pathDirs.flatMap(dir => launchers.filter(path => path === join(dir, basename(path))))[0];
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
  const all = tool.components.filter(item => item.kind === 'plugin');
  // Several settings files can name one plugin. Which file wins differs per tool, so off in any of them counts as off.
  const off = new Set(all.filter(item => item.disabled).map(item => item.name));
  const plugins = all.filter(item => !off.has(item.name));
  // `name@source`; a scoped `@org/name` keeps its first `@`.
  const base = (name: string) => name.replace(/(?<=.)@.*$/, '');
  return repeated(
    plugins,
    item => base(item.name),
    item => item.name,
  ).map(([name, sources]) => ({
    code: 'duplicate-plugin',
    severity: 'info',
    message: `Plugin "${name}" is on more than once: ${sources.join(', ')}`,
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
  const more = names.length > MAX_NAMES ? `, and ${names.length - MAX_NAMES} more` : '';
  const count = names.length === 1 ? '1 skill is' : `${names.length} skills are`;
  const message = `${count} in more than one folder: ${names.slice(0, MAX_NAMES).join(', ')}${more}`;
  return [{ code: 'duplicate-skill', severity: 'info', message, toolId: tool.id, kinds: ['skill'] }];
}

export function duplicateFindings(tool: Tool, facts: Facts): AdapterFinding[] {
  return [...duplicateInstall(tool, facts), ...duplicatePlugins(tool), ...duplicateSkills(tool)];
}
