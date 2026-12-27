import { posix, win32 } from 'node:path';
import { pathDirectories } from '../fs.js';
import type { ScanContext } from '../model.js';
import type { Sink } from './sink.js';

// Whether `name` is a program in the folders of `path`. On Windows its extension may be written out or left out.
async function isProgram({ env, fs, platform }: ScanContext, name: string, path: string | undefined): Promise<boolean> {
  if ((await fs.findOnPath(name, { platform, env: { ...env, PATH: path } })).length) return true;
  const extension = platform === 'win32' ? win32.extname(name) : '';
  if (!extension) return false;
  return (await fs.findOnPath(name.slice(0, -extension.length), { platform, env: { ...env, PATH: path, PATHEXT: extension } })).length > 0;
}

// A name to look up on PATH. `C:server.exe` is not one: Windows reads it as a path relative to that drive.
const isBareName = (command: string): boolean => !!command.trim() && !/[\\/]|^[a-z]:/i.test(command);

async function absoluteProblem(context: ScanContext, command: string): Promise<string | undefined> {
  const windows = context.platform === 'win32';
  const { basename, dirname } = windows ? win32 : posix;
  const folder = dirname(command);
  // A folder with the PATH separator in its name cannot be looked up.
  if (folder.includes(windows ? ';' : ':') || (await isProgram(context, basename(command), folder))) return undefined;
  // With a space it may be a whole command line.
  return /\s/.test(command) ? undefined : 'cannot start: its program does not exist or cannot be run';
}

async function bareNameProblem(context: ScanContext, command: string): Promise<string | undefined> {
  if (/\s/.test(command) || !pathDirectories(context, context.platform === 'win32').length) return undefined;
  if (await isProgram(context, command, context.env.PATH || context.env.Path)) return undefined;
  return 'cannot start: its program is not on the PATH of this scan';
}

// Why a server's program cannot start, or undefined when it can or when that is not known: relative paths, variables and
// whole command lines depend on the client, and looking at a Windows network path would use the network.
async function problem(context: ScanContext, command: string): Promise<string | undefined> {
  if (!command.trim()) return 'has an empty command';
  if (/^~|[$%{]|^[\\/]{2}/.test(command)) return undefined;
  if (isBareName(command)) return bareNameProblem(context, command);
  return (context.platform === 'win32' ? win32 : posix).isAbsolute(command) ? absoluteProblem(context, command) : undefined;
}

// Raises a finding for each MCP server that is on but whose program is missing. The command itself is never reported.
export async function checkMcpCommands(id: string, context: ScanContext, sink: Sink): Promise<void> {
  for (const { server, command, ownPath } of sink.commands ?? []) {
    const known = !server.disabled && !(ownPath && isBareName(command));
    const reason = known ? await problem(context, command) : undefined;
    if (!reason) continue;
    const message = `MCP server "${server.name}" ${reason}`;
    sink.findings.push({ code: 'mcp-command-missing', severity: 'warning', message, path: server.source.path, toolId: id, kinds: ['mcp'] });
  }
}
