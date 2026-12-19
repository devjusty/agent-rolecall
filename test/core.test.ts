import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Adapter, ScanContext } from '../src/model.js';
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
