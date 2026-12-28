import { join } from 'node:path';
import type { NodeInstall, NodeOrigin, ScanContext } from '../model.js';

type Manager = NodeOrigin['manager'];
// Folders of each manager's own where its program, or the shell script that is the manager, can be.
export type ManagerFolders = Partial<Record<Manager, string[]>>;

const PROGRAMS: Partial<Record<Manager, string>> = {
  fnm: 'fnm',
  mise: 'mise',
  asdf: 'asdf',
  nodenv: 'nodenv',
  'nvm-windows': 'nvm',
  'vite-plus': 'vp',
  volta: 'volta',
};
// nvm is only a shell script, and so was asdf before 0.16.
const SCRIPTS: Partial<Record<Manager, string>> = { nvm: 'nvm.sh', asdf: 'asdf.sh' };
const BREW = ['/opt/homebrew', '/usr/local', '/home/linuxbrew/.linuxbrew'];

// Folders that installers and package managers put programs in, which the PATH of this scan can lack.
function commonFolders({ env, home, platform }: ScanContext): string[] {
  const own = [join(home, '.local', 'bin'), join(home, '.cargo', 'bin')];
  if (platform !== 'win32') return [...own, ...BREW.map(root => join(root, 'bin'))];
  const local = env.LOCALAPPDATA;
  return [
    ...own,
    join(home, 'scoop', 'shims'),
    ...(local ? [join(local, 'Microsoft', 'WinGet', 'Links'), join(local, 'nvm')] : []),
    ...(env.ProgramData ? [join(env.ProgramData, 'chocolatey', 'bin')] : []),
    ...(env.ProgramFiles ? [join(env.ProgramFiles, 'Volta')] : []),
  ];
}

async function hasProgram(context: ScanContext, name: string, folders: string[]): Promise<boolean> {
  const paths = [context.env.PATH || context.env.Path, ...folders];
  const found = await Promise.all(
    paths.map(PATH => context.fs.findOnPath(name, { ...context, env: { ...context.env, PATH, Path: PATH } })),
  );
  return found.some(items => items.length > 0);
}

async function hasScript({ fs, platform }: ScanContext, manager: Manager, name: string, folders: string[]): Promise<boolean> {
  // Homebrew's `opt` folders are links, so its own copy is looked for in the Cellar.
  const cellars = platform === 'win32' ? [] : BREW.map(root => join(root, 'Cellar', manager));
  const files = [...folders, `/usr/share/${manager}`].map(folder => join(folder, name));
  const types = await Promise.all([...files, ...cellars].map(path => fs.stat(path)));
  return types.some(type => type.value !== undefined);
}

// Whether a miss says nothing: without a PATH most places are not known, and where nvm-windows 2 keeps its program is not
// confirmed.
async function isUnknown({ env, fs, platform }: ScanContext, manager: Manager): Promise<boolean> {
  if (!env.PATH && !env.Path) return true;
  if (platform !== 'win32' || manager !== 'nvm-windows' || !env.LOCALAPPDATA) return false;
  return (await fs.stat(join(env.LOCALAPPDATA, 'Author Software', 'nvm'))).value !== undefined;
}

// Whether `manager` is on this machine; undefined when that cannot be told.
async function isFound(context: ScanContext, manager: Manager, own: string[]): Promise<boolean | undefined> {
  const program = PROGRAMS[manager];
  const script = SCRIPTS[manager];
  const folders = [...own, ...commonFolders(context)];
  if (program && (await hasProgram(context, program, folders))) return true;
  if (script && (await hasScript(context, manager, script, folders))) return true;
  return (await isUnknown(context, manager)) ? undefined : false;
}

// Marks each install with whether its version manager was found.
export async function withManagers(context: ScanContext, installs: NodeInstall[], folders: ManagerFolders): Promise<NodeInstall[]> {
  const managers = [...new Set(installs.map(install => install.manager as Manager))];
  const found = new Map(
    await Promise.all(managers.map(async manager => [manager, await isFound(context, manager, folders[manager] ?? [])] as const)),
  );
  return installs.map(install => {
    const managerFound = found.get(install.manager as Manager);
    return managerFound === undefined ? install : { ...install, managerFound };
  });
}
