import type { AdapterFinding, NodeInstall, NodeManager, Report, ScanContext } from './model.js';

// Folders that show where a Node.js program comes from. Several managers run it from outside the folder its versions are
// listed in: through a link (fnm, nvm-windows) or from a package store (pnpm, Homebrew, Nix).
const ORIGINS: [NodeManager, RegExp][] = [
  ['fnm', /[\\/](?:fnm_multishells|\.?fnm[\\/]node-versions)[\\/]/i],
  ['nvm', /[\\/]\.?nvm[\\/]versions[\\/]node[\\/]/],
  ['nvm-windows', /[\\/]Author Software[\\/]nvm[\\/]/i],
  ['volta', /[\\/]tools[\\/]image[\\/]node[\\/]/i],
  ['vite-plus', /[\\/]js_runtime[\\/]node[\\/]/i],
  ['mise', /[\\/]mise[\\/]installs[\\/]node[\\/]/i],
  ['asdf', /[\\/]installs[\\/]nodejs[\\/]/],
  ['nodenv', /[\\/]\.nodenv[\\/]versions[\\/]/],
  ['proto', /[\\/]\.proto[\\/]tools[\\/]node[\\/]/i],
  ['pnpm', /[\\/](?:\.pnpm-store|pnpm[\\/](?:nodejs|store|global))[\\/]/i],
  ['scoop', /[\\/]scoop[\\/]apps[\\/]/i],
  ['winget', /[\\/]WinGet[\\/]Packages[\\/]/i],
  ['nix', /^\/nix\/store\//],
  ['snap', /^\/snap\//],
  ['homebrew', /^\/opt\/homebrew\/|\/Cellar\/|\/\.linuxbrew\//],
];

const bare = (version = ''): string => version.replace(/^v/, '');

type Running = NonNullable<ScanContext['node']>;

// The version manager that `node` belongs to; `system` when its path names none known here.
async function managerOf(node: Running, { env, fs, platform }: ScanContext, installs: NodeInstall[]): Promise<NodeManager> {
  const key = (path: string) => (platform === 'win32' ? path.replaceAll('/', '\\').toLowerCase() : path);
  const inside = (folder: string) => key(node.path).startsWith(key(`${folder.replace(/[\\/]+$/, '')}/`));
  const install = installs.find(item => inside(item.path));
  if (install) return install.manager;
  // The variable outlives nvm-windows, and can then name a normal Node.js folder; nvm-windows makes that folder a link.
  const link = env.NVM_SYMLINK;
  if (link && inside(link) && (await fs.readLink(link)).value) return 'nvm-windows';
  return ORIGINS.find(([, pattern]) => pattern.test(node.path))?.[0] ?? 'system';
}

// The report's `node` field; absent when nothing is known about any Node.js.
export async function nodeReport(context: ScanContext, installs: NodeInstall[]): Promise<Report['node']> {
  const { node } = context;
  // Version and path come from the process itself: `node` is never run.
  const current = node && { manager: await managerOf(node, context, installs), version: node.version, path: node.path };
  if (!current && !installs.length) return undefined;
  return { ...(current && { current }), installs };
}

const within = (path: string, folder: string): boolean => {
  const norm = (value: string) => value.replaceAll('\\', '/').replace(/\/+$/, '');
  return norm(path).startsWith(`${norm(folder)}/`);
};

// Whether `install` is the Node.js that ran the scan. When the running program sits inside one of the installs, that one
// is it (two roots can hold the same version); otherwise manager and version decide (links such as NVM_SYMLINK).
export function isCurrent(install: NodeInstall, node: Report['node']): boolean {
  const current = node?.current;
  if (!current) return false;
  if (node.installs.some(item => within(current.path, item.path))) return within(current.path, install.path);
  return install.manager === current.manager && bare(install.version) === bare(current.version);
}

// The folder that holds a manager's versions, from the path of one of them.
const versionsFolder = ({ path, version = '' }: NodeInstall): string => path.slice(0, path.lastIndexOf(version)).replace(/[\\/]+$/, '');

// Node.js versions still on disk while the version manager that installed them was not found, one finding per folder.
// A version in use shows that they are not leftovers, however it got on PATH.
export function leftoverFindings(node: Report['node']): AdapterFinding[] {
  const folders = new Map<string, NodeInstall[]>();
  for (const install of node?.installs ?? []) {
    const folder = versionsFolder(install);
    folders.set(folder, [...(folders.get(folder) ?? []), install]);
  }
  const unused = [...folders].filter(([, installs]) =>
    installs.every(install => install.managerFound === false && !install.active && !isCurrent(install, node)),
  );
  return unused.map(([path, installs]) => {
    const versions = installs.map(install => install.version).join(', ');
    const message = `${installs[0].manager} was not found, but Node.js versions it installed are still on disk (${versions})`;
    return { code: 'leftover-node-versions', severity: 'info', message, path };
  });
}
