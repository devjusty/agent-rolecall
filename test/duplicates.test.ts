import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { duplicateFindings } from '../src/duplicates.js';
import type { Component, Evidence, Report, Tool } from '../src/model.js';
import { sanitizeReport } from '../src/redact.js';

const source: Evidence = { path: '/h/.x/config', detector: 'x', confidence: 'confirmed', scope: 'user', kind: 'config' };
const launcher = (path: string): Evidence => ({ ...source, path, kind: 'executable' });
const tool = (changes: Partial<Tool>): Tool => ({
  id: 'x',
  name: 'X',
  category: 'agent',
  installed: true,
  footprint: true,
  evidence: [],
  components: [],
  capabilities: [],
  installSources: [],
  ...changes,
});
const plugin = (name: string, changes: Partial<Component> = {}): Component => ({ kind: 'plugin', name, source, ...changes });
const skill = (name: string, path: string, changes: Partial<Component> = {}): Component => ({
  kind: 'skill',
  name,
  source,
  referencedPath: path,
  ...changes,
});
const messages = (changes: Partial<Tool>, facts: { versions?: string[]; pathDirs?: string[] } = {}) =>
  duplicateFindings(tool(changes), { versions: new Set(facts.versions), pathDirs: facts.pathDirs ?? [] }).map(f => [
    f.code,
    f.message,
    f.path,
  ]);

test('a tool from two package managers is a duplicate install, with the launcher that runs first', () => {
  const installSources = ['npm', 'pnpm'];
  assert.deepEqual(messages({ installSources }), [['duplicate-install', 'Installed with npm and pnpm', undefined]]);
  const evidence = ['off', 'b', 'a'].map(dir => launcher(join('/', dir, 'x')));
  assert.deepEqual(
    messages({ installSources: ['homebrew', ...installSources], evidence }, { pathDirs: ['/a', '/b'], versions: ['1.2', '1.3'] }),
    [
      [
        'duplicate-install',
        'Installed with homebrew, npm and pnpm, in different versions; this launcher comes first on PATH',
        join('/a/x'),
      ],
    ],
  );
  // A package revision is not another version.
  assert.deepEqual(messages({ installSources }, { versions: ['1.2.3', '1.2.3_1'] })[0][1], 'Installed with npm and pnpm');
  for (const revision of ['1.2.3-1', '1.2.3-1ubuntu2', 'v1.2.3']) {
    assert.deepEqual(messages({ installSources }, { versions: ['1.2.3', revision] })[0][1], 'Installed with npm and pnpm', revision);
  }
  // A prerelease is.
  for (const other of ['1.2.3', '1.2.3-beta.2']) {
    const [[, message]] = messages({ installSources }, { versions: ['1.2.3-beta.1', other] });
    assert.equal(message, 'Installed with npm and pnpm, in different versions', other);
  }
  // Two launchers of one install are fine.
  assert.deepEqual(messages({ installSources: ['homebrew'], evidence }), []);
});

test('a plugin that is on more than once is a duplicate', () => {
  assert.deepEqual(messages({ components: [plugin('a@one'), plugin('a'), plugin('b@one')] }), [
    ['duplicate-plugin', 'Plugin "a" is on more than once: a, a@one', undefined],
  ]);
  const scoped = [plugin('@org/a@1.0.0'), plugin('@org/a@2.0.0')];
  assert.deepEqual(messages({ components: scoped })[0][1], 'Plugin "@org/a" is on more than once: @org/a@1.0.0, @org/a@2.0.0');
  for (const components of [
    [plugin('a@one'), plugin('a@one')],
    [plugin('a@one'), plugin('a@two', { disabled: true })],
    [plugin('a@one'), plugin('a@two'), plugin('a@two', { disabled: true })],
    [plugin('@org/a'), plugin('@org/b')],
    [plugin('[unverified plugin]'), plugin('[unverified plugin]')],
  ])
    assert.deepEqual(messages({ components }), []);
});

test('a skill name in two folders is one finding per tool', () => {
  const components = [skill('a', '/1/a'), skill('a', '/2/a'), skill('b', '/1/b'), skill('b', '/2/b'), skill('c', '/1/c')];
  assert.deepEqual(messages({ components }), [['duplicate-skill', '2 skills are in more than one folder: a, b', undefined]]);
  assert.deepEqual(messages({ components: components.slice(0, 2) })[0][1], '1 skill is in more than one folder: a');
  const many = Array.from({ length: 12 }, (_, i) => String(i + 10)).flatMap(name => [skill(name, `/1/${name}`), skill(name, `/2/${name}`)]);
  assert.match(String(messages({ components: many })[0][1]), /^12 skills are in more than one folder: 10, .*, 19, and 2 more$/);
  // A name such as `python` before other words would look like a command line, and the whole message would be redacted.
  const python = [...many.slice(0, 18), skill('python', '/1/p'), skill('python', '/2/p'), ...many.slice(18)];
  const [finding] = duplicateFindings(tool({ components: python }), { versions: new Set(), pathDirs: [] });
  assert.match(finding.message, /python, and 3 more$/);
  assert.deepEqual(sanitizeReport({ findings: [finding] } as unknown as Report), { findings: [finding] });
  // Links to one file, a missing skill and a skill turned off do not count.
  for (const second of [skill('a', '/1/a'), skill('a', '/2/a', { status: 'missing' }), skill('a', '/2/a', { disabled: true })])
    assert.deepEqual(messages({ components: [skill('a', '/1/a'), second] }), []);
});
