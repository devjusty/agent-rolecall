import assert from 'node:assert/strict';
import { chmod, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { createReadonlyFs, evidencePresence } from '../src/fs.js';
import type { Evidence } from '../src/model.js';
import { makeTempDir } from './helpers.js';

const evidence = (kind: Evidence['kind']): Evidence => ({
  path: '/test',
  detector: 'test',
  confidence: 'confirmed',
  scope: 'user',
  kind,
});

test('evidence classifies installation and footprint independently', () => {
  assert.deepEqual(evidencePresence([evidence('config')]), { installed: false, footprint: true });
  assert.deepEqual(evidencePresence([evidence('directory')]), { installed: false, footprint: true });
  for (const kind of ['package', 'extension', 'executable'] as const) {
    assert.deepEqual(evidencePresence([evidence(kind)]), { installed: true, footprint: false });
  }
  assert.deepEqual(evidencePresence([evidence('config'), evidence('package')]), { installed: true, footprint: true });
});

test('missing, unreadable and symlink paths are bounded', async () => {
  const root = await makeTempDir('inventory-fs-');
  try {
    const fs = createReadonlyFs();
    assert.deepEqual(await fs.stat(join(root, 'missing')), {});
    await mkdir(join(root, 'folder'));
    await writeFile(join(root, 'folder', 'setting'), 'ok');
    await symlink('/etc', join(root, 'folder', 'external'));
    assert.deepEqual(await fs.stat(join(root, 'folder', 'external')), {});
    assert.deepEqual(await fs.readText(join(root, 'folder')), { error: 'unreadable' });
    assert.deepEqual(await fs.list(join(root, 'folder')), { value: ['setting'] });
    await symlink('/etc', join(root, 'linked'));
    assert.deepEqual(await fs.readText(join(root, 'linked', 'hosts')), {});
    await writeFile(join(root, 'big'), 'x'.repeat(1024 * 1024 + 1));
    assert.deepEqual(await fs.readText(join(root, 'big')), { error: 'too-large' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PATH inspection handles Unix executables and Windows PATHEXT without spawning', async () => {
  const root = await makeTempDir('inventory-path-');
  try {
    const fs = createReadonlyFs();
    await writeFile(join(root, 'herdr'), '');
    await chmod(join(root, 'herdr'), 0o755);
    await writeFile(join(root, 'agent-browser.EXE'), '');
    await symlink(join(root, 'herdr'), join(root, 'linked-herdr'));
    assert.deepEqual(await fs.findOnPath('herdr', { platform: 'linux', env: { PATH: root } }), [join(root, 'herdr')]);
    assert.deepEqual(await fs.findOnPath('herdr', { platform: 'darwin', env: { PATH: root } }), [join(root, 'herdr')]);
    assert.deepEqual(await fs.findOnPath('agent-browser', { platform: 'win32', env: { PATH: root, PATHEXT: '.EXE;.CMD' } }), [
      join(root, 'agent-browser.EXE'),
    ]);
    assert.deepEqual(
      (await fs.findOnPath('agent-browser', { platform: 'win32', env: { PATH: `"${root}"`, PATHEXT: '.exe;.cmd' } })).map(path =>
        path.toLowerCase(),
      ),
      [join(root, 'agent-browser.exe').toLowerCase()],
    );
    assert.deepEqual(await fs.findOnPath('linked-herdr', { platform: 'linux', env: { PATH: root } }), [join(root, 'linked-herdr')]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('readLink returns a symlink target as text and nothing for files or paths under a linked folder', async () => {
  const root = await makeTempDir('inventory-readlink-');
  try {
    await mkdir(join(root, 'real'));
    await writeFile(join(root, 'real', 'file'), '');
    await symlink('../missing/target', join(root, 'real', 'dangling'));
    await symlink(join(root, 'real'), join(root, 'linked'));
    const fs = createReadonlyFs();
    // Windows reports the target with backslashes.
    assert.equal((await fs.readLink(join(root, 'real', 'dangling'))).value?.replaceAll('\\', '/'), '../missing/target');
    assert.deepEqual(await fs.readLink(join(root, 'real', 'file')), {});
    assert.deepEqual(await fs.readLink(join(root, 'absent')), {});
    assert.deepEqual(await fs.readLink(join(root, 'linked', 'dangling')), {});
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('deadLinks finds launcher links to nothing, and nothing else', async () => {
  const root = await makeTempDir('dead-links-');
  try {
    const fs = createReadonlyFs();
    await writeFile(join(root, 'real'), '', { mode: 0o755 });
    await symlink(join(root, 'real'), join(root, 'live'));
    await symlink(join(root, 'gone'), join(root, 'dead'));
    await symlink('dead', join(root, 'chained'));
    const search = { platform: 'linux' as const, env: { PATH: root } };
    const found = await Promise.all(['real', 'live', 'absent', 'dead', 'chained'].map(name => fs.deadLinks(name, search)));
    assert.deepEqual(found, [[], [], [], [join(root, 'dead')], [join(root, 'chained')]]);
    // One link reached through a linked PATH folder, or through two spellings of a Windows extension, is one link.
    await symlink(root, join(root, 'again'));
    const twice = { platform: 'linux' as const, env: { PATH: [root, join(root, 'again')].join(delimiter) } };
    assert.deepEqual(await fs.deadLinks('dead', twice), [join(root, 'dead')]);
    await symlink(join(root, 'gone'), join(root, 'tool.cmd'));
    assert.equal((await fs.deadLinks('tool', { platform: 'win32', env: { PATH: root, PATHEXT: '.cmd' } })).length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
