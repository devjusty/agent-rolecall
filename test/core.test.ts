import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Adapter, NodeOrigin, ScanContext } from '../src/model.js';
import { scan } from '../src/scan.js';

test('merges overlapping evidence and survives a failing adapter', async () => {
  const context = {
    home: '/home/example',
    cwd: '/work',
    platform: 'linux',
    env: {},
    fs: {} as ScanContext['fs'],
    probe: {} as ScanContext['probe'],
  } as ScanContext;
  const adapters: Adapter[] = [
    {
      id: 'first',
      async scan() {
        return {
          tools: [
            {
              id: 'herdr',
              name: 'Herdr',
              category: 'developer-tool',
              installed: false,
              footprint: true,
              evidence: [{ path: '/home/example/.herdr', detector: 'first', confidence: 'inferred', scope: 'user', kind: 'config' }],
              components: [],
              capabilities: [],
              installSources: [],
            },
          ],
          findings: [],
        };
      },
    },
    {
      id: 'broken',
      async scan() {
        throw new Error('bad secret');
      },
    },
    {
      id: 'second',
      async scan() {
        return {
          tools: [
            {
              id: 'herdr',
              name: 'Herdr',
              category: 'developer-tool',
              installed: true,
              footprint: false,
              evidence: [{ path: '/usr/bin/herdr', detector: 'second', confidence: 'confirmed', scope: 'system', kind: 'executable' }],
              components: [],
              capabilities: ['CLI'],
              installSources: ['homebrew'],
            },
          ],
          findings: [],
        };
      },
    },
  ];
  const report = await scan(context, adapters);
  assert.equal(report.schemaVersion, 1);
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['herdr'],
  );
  assert.equal(report.tools[0].installed, true);
  assert.equal(report.tools[0].footprint, true);
  assert.deepEqual(report.tools[0].installSources, ['homebrew']);
  assert.equal(report.tools[0].evidence.length, 2);
  assert.equal(report.findings[0].code, 'adapter-error');
  assert.equal(report.findings[0].message.includes('bad secret'), false);
});

test('all detectors failing is marked as globally incomplete', async () => {
  const context = {
    home: '/home/a',
    cwd: '/work',
    platform: 'linux',
    env: {},
    fs: {} as ScanContext['fs'],
    probe: {} as ScanContext['probe'],
  } as ScanContext;
  const report = await scan(context, [
    {
      id: 'one',
      async scan() {
        throw new Error('fail');
      },
    },
    {
      id: 'two',
      async scan() {
        throw new Error('fail');
      },
    },
  ]);
  assert.ok(report.findings.some(finding => finding.code === 'scan-incomplete' && finding.severity === 'error'));
});

test('a PATH launcher linking into an off-PATH npm install is that install, not an extra copy', async () => {
  const install = '/home/a/.nvm/versions/node/v22.0.0';
  const launcher = '/home/a/.local/bin/codex';
  const run = async (links: Record<string, string>) => {
    const context = {
      home: '/home/a',
      cwd: '/work',
      platform: 'linux',
      env: {},
      fs: {
        async readLink(path: string) {
          return path in links ? { value: links[path] } : {};
        },
      } as unknown as ScanContext['fs'],
      probe: {} as ScanContext['probe'],
    } as ScanContext;
    const evidence = (path: string, kind: 'package' | 'executable') => ({
      path,
      detector: 'x',
      confidence: 'confirmed' as const,
      scope: 'user' as const,
      kind,
      ...(kind === 'package' && { node: { manager: 'nvm' as const, version: 'v22.0.0', active: false } }),
    });
    const adapter: Adapter = {
      id: 'x',
      async scan() {
        return {
          tools: [
            {
              id: 'codex',
              name: 'Codex',
              category: 'agent',
              installed: true,
              footprint: false,
              version: '0.5.0',
              evidence: [evidence(`${install}/lib/node_modules/@openai/codex/package.json`, 'package'), evidence(launcher, 'executable')],
              components: [],
              capabilities: [],
              installSources: ['npm'],
            },
          ],
          findings: [],
        };
      },
    };
    return scan(context, [adapter]);
  };
  const linked = await run({ [launcher]: `${install}/bin/codex` });
  assert.equal(linked.tools[0].version, '0.5.0');
  assert.deepEqual(
    linked.findings.map(finding => finding.code),
    [],
  );
  const separate = await run({});
  assert.equal(separate.tools[0].version, undefined);
  assert.deepEqual(
    separate.findings.map(finding => finding.code),
    ['extra-package-copy'],
  );
});

test('linking one tool launcher into an off-PATH install does not link the other tools in it', async () => {
  const install = '/home/a/.nvm/versions/node/v22.0.0';
  const node: NodeOrigin = { manager: 'nvm', version: 'v22.0.0', active: false };
  const context = {
    home: '/home/a',
    cwd: '/work',
    platform: 'linux',
    env: {},
    fs: {
      async readLink(path: string) {
        return path === '/home/a/.local/bin/codex' ? { value: `${install}/bin/codex` } : {};
      },
    } as unknown as ScanContext['fs'],
    probe: {} as ScanContext['probe'],
  } as ScanContext;
  const tool = (id: string, launcher?: string) => ({
    id,
    name: id,
    category: 'agent' as const,
    installed: true,
    footprint: false,
    evidence: [
      // The same object for every package of one install, as the managed detector builds it.
      {
        path: `${install}/lib/node_modules/${id}/package.json`,
        detector: 'x',
        confidence: 'confirmed' as const,
        scope: 'user' as const,
        kind: 'package' as const,
        node,
      },
      ...(launcher
        ? [{ path: launcher, detector: 'x', confidence: 'confirmed' as const, scope: 'user' as const, kind: 'executable' as const }]
        : []),
    ],
    components: [],
    capabilities: [],
    installSources: ['npm'],
  });
  const adapter: Adapter = {
    id: 'x',
    async scan() {
      return { tools: [tool('codex', '/home/a/.local/bin/codex'), tool('opencode')], findings: [] };
    },
  };
  const report = await scan(context, [adapter]);
  assert.deepEqual(
    report.findings.map(finding => [finding.code, finding.toolIds]),
    [['package-not-on-path', ['opencode']]],
  );
  assert.equal(node.linked, undefined);
});
