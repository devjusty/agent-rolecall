import { dirname, isAbsolute, join, win32 } from 'node:path';
import { catalog, classify, type PackageSource } from '../catalog.js';
import type { Adapter, AdapterFinding, NodeInstall, NodeOrigin, ScanContext, Tool } from '../model.js';
import { type ManagerFolders, withManagers } from './node-managers.js';
import { installsOnPath, type OnPath } from './node-origin.js';
import { NODE_PACKAGE_NAME, packageTool, validVersion } from './package-record.js';

const MAX_VERSIONS = 64;

type Result = { tools: Tool[]; findings: AdapterFinding[]; covered?: string[]; nodes?: NodeInstall[] };
type ClassificationSource = 'npm' | 'pnpm';
type InstallSource = ClassificationSource | 'volta' | 'mise';

function malformed(result: Result): void {
  result.findings.push({
    code: 'malformed-package-metadata',
    severity: 'warning',
    message: 'managed Node.js package metadata was invalid',
  });
}

function unreadable(result: Result): void {
  if (result.findings.some(finding => finding.code === 'package-source-unreadable')) return;
  result.findings.push({
    code: 'package-source-unreadable',
    severity: 'info',
    message: 'managed Node.js package directories could not be read',
  });
}

function addTool(
  result: Result,
  classificationSource: ClassificationSource,
  installSource: InstallSource,
  name: string,
  version: string | undefined,
  path: string,
  node?: NodeOrigin,
): void {
  const tool = packageTool(classificationSource, name, version, { path, detector: 'managed', scope: 'user', node }, installSource);
  if (tool) result.tools.push(tool);
}

function names(source: PackageSource): string[] {
  return catalog.flatMap(entry => entry.packages[source] ?? []).filter(name => NODE_PACKAGE_NAME.test(name));
}

function nvmRoots(context: ScanContext): string[] {
  if (context.env.NVM_DIR) return [context.env.NVM_DIR];
  return [join(context.home, '.nvm'), join(context.env.XDG_CONFIG_HOME || join(context.home, '.config'), 'nvm')];
}

// fnm's base folder (`default_base_dir` in fnm's `src/directories.rs`): on Windows `%APPDATA%\fnm` or `~/.fnm`.
function fnmRoots(context: ScanContext): string[] {
  if (context.env.FNM_DIR) return [context.env.FNM_DIR];
  if (context.platform === 'win32') {
    return [join(context.env.APPDATA || join(context.home, 'AppData/Roaming'), 'fnm'), join(context.home, '.fnm')];
  }
  return [
    join(context.env.XDG_DATA_HOME || join(context.home, '.local/share'), 'fnm'),
    join(context.home, '.fnm'),
    ...(context.platform === 'darwin' ? [join(context.home, 'Library/Application Support/fnm')] : []),
  ];
}

function voltaRoot(context: ScanContext): string {
  if (context.env.VOLTA_HOME) return context.env.VOLTA_HOME;
  if (context.platform === 'win32') return join(context.env.LOCALAPPDATA || join(context.home, 'AppData/Local'), 'Volta');
  return join(context.home, '.volta');
}

function miseInstallsRoot(context: ScanContext): string {
  if (context.env.MISE_INSTALLS_DIR) return context.env.MISE_INSTALLS_DIR;
  if (context.env.MISE_DATA_DIR) return join(context.env.MISE_DATA_DIR, 'installs');
  if (context.platform === 'win32') {
    return join(context.env.XDG_DATA_HOME || context.env.LOCALAPPDATA || join(context.home, 'AppData/Local'), 'mise/installs');
  }
  return join(context.env.XDG_DATA_HOME || join(context.home, '.local/share'), 'mise/installs');
}

// mise's own Node.js (`mise use node@22`), whose `npm install -g` goes into that version's folder. On Windows the
// install folder itself holds `node.exe` and `node_modules`. Shims live in the data folder, beside `installs`.
function miseNodeLayout(context: ScanContext): NodeLayout {
  const installs = miseInstallsRoot(context);
  const versionsDir = join(installs, 'node');
  const dataDir = context.env.MISE_DATA_DIR || dirname(installs);
  return {
    manager: 'mise',
    versionsDir,
    installFor: version => join(versionsDir, version),
    modules: context.platform === 'win32' ? 'node_modules' : 'lib/node_modules',
    shims: join(dataDir, 'shims'),
  };
}

// asdf's Node.js plugin (`nodejs`): versions under `<data>/installs/nodejs`, run only through `<data>/shims`.
function asdfNodeLayout(context: ScanContext): NodeLayout {
  const dataDir = context.env.ASDF_DATA_DIR || join(context.home, '.asdf');
  const versionsDir = join(dataDir, 'installs/nodejs');
  return {
    manager: 'asdf',
    versionsDir,
    installFor: version => join(versionsDir, version),
    modules: 'lib/node_modules',
    shims: join(dataDir, 'shims'),
  };
}

// nodenv: versions under `<root>/versions`, run only through `<root>/shims`.
function nodenvLayout(context: ScanContext): NodeLayout {
  const root = context.env.NODENV_ROOT || join(context.home, '.nodenv');
  const versionsDir = join(root, 'versions');
  return {
    manager: 'nodenv',
    versionsDir,
    installFor: version => join(versionsDir, version),
    modules: 'lib/node_modules',
    shims: join(root, 'shims'),
  };
}

// Vite+ (`vp`): Node.js versions under `<data>/js_runtime/node`, run through shims in its `bin` folder. `VP_HOME`, else
// the older single folder ~/.vite-plus, `VP_DATA_DIR` and the platform's data folder (Vite+'s rfcs/directory-layout.md).
function vitePlusRoots({ env, home, platform }: ScanContext): { data: string; bin: string }[] {
  const isFull = platform === 'win32' ? win32.isAbsolute : isAbsolute;
  const absolute = (value: string | undefined): string[] => (value && isFull(value) ? [value] : []);
  const single = (root: string) => ({ data: root, bin: join(root, 'bin') });
  if (absolute(env.VP_HOME).length) return absolute(env.VP_HOME).map(single);
  const [local = join(home, platform === 'win32' ? 'AppData/Local' : '.local/share')] = absolute(
    platform === 'win32' ? env.LOCALAPPDATA : env.XDG_DATA_HOME,
  );
  const base = single(join(local, 'vite-plus'));
  const [customBin] = absolute(env.VP_BIN_DIR);
  const roots = [
    single(join(home, '.vite-plus')),
    ...absolute(env.VP_DATA_DIR).map(data => ({ data, bin: customBin ?? join(data, 'bin') })),
    platform === 'win32' ? { ...base, data: join(base.data, 'data') } : base,
  ];
  // The same data folder named twice (e.g. `VP_DATA_DIR` set to the default) is one install.
  const key = ({ data }: { data: string }) => {
    const path = data.replaceAll('\\', '/').replace(/\/+$/, '');
    return platform === 'win32' ? path.toLowerCase() : path;
  };
  return roots.filter((root, index) => roots.findIndex(other => key(other) === key(root)) === index);
}

function vitePlusLayouts(context: ScanContext): NodeLayout[] {
  const modules = context.platform === 'win32' ? 'node_modules' : 'lib/node_modules';
  return vitePlusRoots(context).map(({ data, bin }) => {
    const versionsDir = join(data, 'js_runtime/node');
    return { manager: 'vite-plus', versionsDir, installFor: version => join(versionsDir, version), modules, shims: bin };
  });
}

// Volta's Node.js versions, run through shims in `<root>/bin`. Its global packages are kept apart; see `scanVolta()`.
function voltaNodeLayout(context: ScanContext): NodeLayout {
  const root = voltaRoot(context);
  const versionsDir = join(root, 'tools/image/node');
  const modules = context.platform === 'win32' ? 'node_modules' : 'lib/node_modules';
  return { manager: 'volta', versionsDir, installFor: version => join(versionsDir, version), modules, shims: join(root, 'bin') };
}

// The Windows installer's npm prefix: its built-in `npmrc` sets `prefix=${APPDATA}\npm` and adds that folder to PATH.
// Globals sit in `<prefix>\node_modules` and launchers in the prefix itself. Package managers are not probed on
// Windows, so this is the only source for them there. A prefix changed in a user's `.npmrc` is not followed.
async function scanWindowsNpm(context: ScanContext, onPath: OnPath | undefined, result: Result): Promise<void> {
  if (context.platform !== 'win32' || !context.env.APPDATA) return;
  const prefix = join(context.env.APPDATA, 'npm');
  const node: NodeOrigin = { manager: 'system', ...(onPath ? { active: onPath.has(prefix) } : {}) };
  const modules = join(prefix, 'node_modules');
  for (const name of names('npm')) {
    await scanPackage(context, 'npm', 'npm', name, join(modules, name, 'package.json'), result, node);
  }
  // Nothing else has been read yet, so any finding is about this folder.
  if (!result.findings.length && (await context.fs.stat(modules)).value === 'directory')
    result.covered = [...(result.covered ?? []), 'npm'];
}

// nvm-windows (Windows only). v1 keeps versions in `%NVM_HOME%\v<version>` and links `NVM_SYMLINK` (on PATH) to the
// active one; its `settings.txt` can move the root but also holds proxy settings, so it is not read. v2 keeps versions
// in `%LOCALAPPDATA%\Author Software\nvm\installs\v<version>` by default (a custom root is in the registry, not
// read) and puts `.shim` (default) or a `.nodejs` link to the active version on PATH. Globals sit in each version's
// `node_modules`, beside `node.exe`.
function nvmWindowsLayouts(context: ScanContext): NodeLayout[] {
  if (context.platform !== 'win32') return [];
  const versions = /^v\d/;
  const layout = (versionsDir: string, shims?: string): NodeLayout => ({
    manager: 'nvm-windows',
    versionsDir,
    installFor: version => join(versionsDir, version),
    modules: 'node_modules',
    versions,
    ...(shims ? { shims } : {}),
  });
  const data = context.env.LOCALAPPDATA ? join(context.env.LOCALAPPDATA, 'Author Software/nvm') : undefined;
  return [
    ...(context.env.NVM_HOME ? [layout(context.env.NVM_HOME)] : []),
    ...(data ? [layout(join(data, 'installs'), join(data, '.shim'))] : []),
  ];
}

async function scanPackage(
  context: ScanContext,
  classificationSource: ClassificationSource,
  installSource: InstallSource,
  name: string,
  path: string,
  result: Result,
  node?: NodeOrigin,
): Promise<boolean> {
  const file = await context.fs.readText(path);
  if (file.error) {
    unreadable(result);
    return true;
  }
  if (file.value === undefined) return false;
  try {
    const manifest: unknown = JSON.parse(file.value);
    if (!isObject(manifest) || (manifest.name !== undefined && manifest.name !== name)) {
      malformed(result);
      return true;
    }
    const version = manifest.version;
    if (!validVersion(version)) malformed(result);
    else addTool(result, classificationSource, installSource, name, version, path, node);
  } catch {
    malformed(result);
  }
  return true;
}

// A Node.js version manager's layout: the install folder of a version and its global `node_modules` inside it.
// `shims`: a shim folder that can run a version without that version's own folder being on PATH.
type NodeLayout = {
  manager: NodeOrigin['manager'];
  versionsDir: string;
  installFor: (version: string) => string;
  modules: string;
  shims?: string;
  // Only folder names matching this are versions (the folder also holds the manager's own files).
  versions?: RegExp;
};

// Whether each install's global bin folder is on PATH, or undefined when that cannot be told from PATH: an empty
// PATH, or a shim folder on PATH while none of the manager's installs is (the shim picks the version from config).
function activeFor(layout: NodeLayout, installs: string[], onPath: OnPath | undefined): ((install: string) => boolean) | undefined {
  if (!onPath) return undefined;
  const direct = installs.some(install => onPath.has(install));
  if (!direct && layout.shims && onPath.has(layout.shims)) return undefined;
  return install => onPath.has(install);
}

async function scanNode(context: ScanContext, layout: NodeLayout, onPath: OnPath | undefined, result: Result): Promise<void> {
  const listed = await context.fs.list(layout.versionsDir);
  if (listed.error) {
    unreadable(result);
    return;
  }
  const versions = (listed.value ?? []).filter(name => !layout.versions || layout.versions.test(name)).slice(0, MAX_VERSIONS);
  const active = activeFor(
    layout,
    versions.map(version => layout.installFor(version)),
    onPath,
  );
  for (const version of versions) {
    const install = layout.installFor(version);
    const node: NodeOrigin = { manager: layout.manager, version, ...(active ? { active: active(install) } : {}) };
    const before = result.tools.length;
    for (const name of names('npm')) {
      await scanPackage(context, 'npm', 'npm', name, join(install, layout.modules, name, 'package.json'), result, node);
    }
    // The folder can also hold the manager's own files, such as fnm's `.downloads`.
    if (!/^v?\d/.test(version)) continue;
    const tools = result.tools.slice(before).map(tool => ({ id: tool.id, ...(tool.version && { version: tool.version }) }));
    result.nodes = [...(result.nodes ?? []), { ...node, path: install, ...(tools.length && { tools }) }];
  }
}

// pnpm's home: `PNPM_HOME`, then `XDG_DATA_HOME/pnpm`, then the platform default (`getDataDir` in pnpm's config).
function pnpmRoots(context: ScanContext): string[] {
  if (context.env.PNPM_HOME) return [context.env.PNPM_HOME];
  if (context.platform === 'win32') {
    const fallback = context.env.LOCALAPPDATA ? join(context.env.LOCALAPPDATA, 'pnpm') : join(context.home, '.pnpm');
    return [...(context.env.XDG_DATA_HOME ? [join(context.env.XDG_DATA_HOME, 'pnpm')] : []), fallback];
  }
  return [
    join(context.env.XDG_DATA_HOME || join(context.home, '.local/share'), 'pnpm'),
    ...(context.platform === 'darwin' ? [join(context.home, 'Library/pnpm')] : []),
  ];
}

function lockfileVersion(lock: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`^ {6}['"]?${escaped}['"]?:\\n(?: {8}[^\\n]*\\n)*? {8}version: ([^\\s(]+)`, 'm').exec(
    lock.split(/^packages:/m)[0],
  );
  return match && validVersion(match[1]) ? match[1] : undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Dependency map of a package.json: undefined when absent, null when the file or field is malformed.
function parseDependencies(text: string): object | undefined | null {
  try {
    const manifest: unknown = JSON.parse(text);
    if (!isObject(manifest)) return null;
    const { dependencies } = manifest;
    if (dependencies === undefined) return undefined;
    return isObject(dependencies) ? dependencies : null;
  } catch {
    return null;
  }
}

type PnpmRead = 'absent' | 'read' | 'incomplete';

async function scanPnpmInstall(context: ScanContext, dir: string, result: Result): Promise<PnpmRead> {
  const path = join(dir, 'package.json');
  const file = await context.fs.readText(path);
  if (file.error) {
    unreadable(result);
    return 'incomplete';
  }
  if (file.value === undefined) return 'absent';
  const dependencies = parseDependencies(file.value);
  if (dependencies === undefined) return 'read';
  if (dependencies === null) {
    malformed(result);
    return 'incomplete';
  }
  const lock = (await context.fs.readText(join(dir, 'pnpm-lock.yaml'))).value;
  for (const name of Object.keys(dependencies)) {
    if (!NODE_PACKAGE_NAME.test(name) || !classify('pnpm', name)) continue;
    addTool(result, 'pnpm', 'pnpm', name, lock === undefined ? undefined : lockfileVersion(lock, name), path);
  }
  return 'read';
}

// Applies `read` to each folder in `dir`; stray files are ignored. The result is `incomplete` when any folder could not
// be read or accounted for, or was past the limit, and `absent` when there were no installs at all.
async function readPnpmFolders(
  context: ScanContext,
  dir: string,
  result: Result,
  read: (path: string) => Promise<PnpmRead>,
): Promise<PnpmRead> {
  const listed = await context.fs.list(dir);
  if (listed.error) {
    unreadable(result);
    return 'incomplete';
  }
  const names = listed.value ?? [];
  const reads: PnpmRead[] = names.length > MAX_VERSIONS ? ['incomplete'] : [];
  for (const name of names.slice(0, MAX_VERSIONS)) {
    if ((await context.fs.stat(join(dir, name))).value !== 'file') reads.push(await read(join(dir, name)));
  }
  if (reads.includes('incomplete')) return 'incomplete';
  return reads.includes('read') ? 'read' : 'absent';
}

async function scanPnpm(context: ScanContext, root: string, result: Result): Promise<PnpmRead> {
  return readPnpmFolders(context, join(root, 'global'), result, async dir => {
    // pnpm 10 keeps the install in global/<n>; pnpm 11 nests installs in global/v11/<id>.
    const install = await scanPnpmInstall(context, dir, result);
    if (install !== 'absent') return install;
    return readPnpmFolders(context, dir, result, async child => {
      const nested = await scanPnpmInstall(context, child, result);
      // A folder with no install where one belongs is a layout this scanner does not know.
      return nested === 'absent' ? 'incomplete' : nested;
    });
  });
}

async function scanVolta(context: ScanContext, root: string, result: Result): Promise<void> {
  for (const name of names('npm')) {
    const packageRoot = join(root, 'tools/image/packages', name);
    const modulesRoots = context.platform === 'win32' ? ['node_modules', 'lib/node_modules'] : ['lib/node_modules'];
    for (const modulesRoot of modulesRoots) {
      const path = join(packageRoot, modulesRoot, name, 'package.json');
      if (await scanPackage(context, 'npm', 'volta', name, path, result)) break;
    }
  }
}

function misePackageDirectory(name: string): string {
  return `npm-${name.replace(/^@/, '').replaceAll('/', '-')}`;
}

async function scanMise(context: ScanContext, installsRoot: string, result: Result): Promise<void> {
  for (const name of names('npm')) {
    const versionsDir = join(installsRoot, misePackageDirectory(name));
    const listed = await context.fs.list(versionsDir);
    if (listed.error) {
      unreadable(result);
      continue;
    }
    for (const version of (listed.value ?? []).slice(0, MAX_VERSIONS)) {
      const versionDir = join(versionsDir, version);
      const packagePath = join(versionDir, 'node_modules', name, 'package.json');
      const found = await scanPackage(context, 'npm', 'mise', name, packagePath, result);
      if (found) continue;
      await scanPackage(context, 'npm', 'mise', name, join(versionDir, 'lib/node_modules', name, 'package.json'), result);
    }
  }
}

function nvmLayouts(context: ScanContext): NodeLayout[] {
  return nvmRoots(context).map(root => {
    const versionsDir = join(root, 'versions/node');
    return { manager: 'nvm', versionsDir, installFor: version => join(versionsDir, version), modules: 'lib/node_modules' };
  });
}

function fnmLayouts(context: ScanContext): NodeLayout[] {
  // On Windows the install folder holds `node.exe` and `node_modules` (npm's prefix is the `node.exe` folder).
  const modules = context.platform === 'win32' ? 'node_modules' : 'lib/node_modules';
  return fnmRoots(context).map(root => {
    const versionsDir = join(root, 'node-versions');
    return { manager: 'fnm', versionsDir, installFor: version => join(versionsDir, version, 'installation'), modules };
  });
}

// Each manager's own folders that can hold its program or script.
function managerFolders(context: ScanContext): ManagerFolders {
  const { env, home } = context;
  const mise = env.MISE_INSTALL_PATH;
  const asdf = env.ASDF_DIR || join(home, '.asdf');
  return {
    nvm: nvmRoots(context),
    fnm: fnmRoots(context),
    // This variable names the program itself.
    mise: mise && isAbsolute(mise) ? [dirname(mise)] : [],
    asdf: [asdf, join(asdf, 'bin')],
    nodenv: [join(env.NODENV_ROOT || join(home, '.nodenv'), 'bin')],
    'nvm-windows': env.NVM_HOME ? [env.NVM_HOME] : [],
    'vite-plus': vitePlusRoots(context).map(root => root.bin),
    volta: [join(voltaRoot(context), 'bin')],
  };
}

export const managedAdapter: Adapter = {
  id: 'managed',
  async scan(context) {
    const result: Result = { tools: [], findings: [] };
    const onPath = await installsOnPath(context);
    await scanWindowsNpm(context, onPath, result);
    for (const layout of [...nvmLayouts(context), ...fnmLayouts(context)]) await scanNode(context, layout, onPath, result);
    const pnpmReads: PnpmRead[] = [];
    for (const root of pnpmRoots(context)) pnpmReads.push(await scanPnpm(context, root, result));
    if (pnpmReads.includes('read') && !pnpmReads.includes('incomplete')) result.covered = [...(result.covered ?? []), 'pnpm'];
    await scanVolta(context, voltaRoot(context), result);
    await scanMise(context, miseInstallsRoot(context), result);
    await scanNode(context, miseNodeLayout(context), onPath, result);
    await scanNode(context, asdfNodeLayout(context), onPath, result);
    await scanNode(context, nodenvLayout(context), onPath, result);
    for (const layout of [...nvmWindowsLayouts(context), ...vitePlusLayouts(context), voltaNodeLayout(context)])
      await scanNode(context, layout, onPath, result);
    if (result.nodes) result.nodes = await withManagers(context, result.nodes, managerFolders(context));
    return result;
  },
};
