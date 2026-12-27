import { posix, win32 } from 'node:path';
import { pathDirectories } from '../fs.js';
import type { ScanContext } from '../model.js';
import type { Sink } from './sink.js';

// Whether `name` is a program in the folders of `path`. On Windows a name that has an extension is looked up with it.
async function isProgram(context: ScanContext, name: string, path: string | undefined): Promise<boolean> {
  const extension = context.platform === 'win32' ? win32.extname(name) : '';
  const env = { ...context.env, PATH: path, ...(extension && { PATHEXT: extension }) };
  return (await context.fs.findOnPath(name.slice(0, name.length - extension.length), { platform: context.platform, env })).length > 0;
}

// Why a server's program cannot start, or undefined when it can or when that is not known: relative paths, variables and
// whole command lines depend on the client, and looking at a Windows network path would use the network.
async function problem(context: ScanContext, command: string): Promise<string | undefined> {
  if (!command.trim()) return 'has an empty command';
  if (/^~|[$%{]|^[\\/]{2}/.test(command)) return undefined;
  const windows = context.platform === 'win32';
  const { basename, dirname, isAbsolute } = windows ? win32 : posix;
  if (isAbsolute(command)) {
    const folder = dirname(command);
    // A folder with the PATH separator in its name cannot be looked up.
    if (folder.includes(windows ? ';' : ':') || (await isProgram(context, basename(command), folder))) return undefined;
    return 'cannot start: its program does not exist';
  }
  if (/[\\/\s]/.test(command) || !pathDirectories(context, windows).length) return undefined;
  if (await isProgram(context, command, context.env.PATH || context.env.Path)) return undefined;
  return 'cannot start: its program is not on the PATH of this scan';
}

// Raises a finding for each MCP server that is on but whose program is missing. The command itself is never reported.
export async function checkMcpCommands(id: string, context: ScanContext, sink: Sink): Promise<void> {
  for (const { server, command } of sink.commands ?? []) {
    const reason = server.disabled ? undefined : await problem(context, command);
    if (!reason) continue;
    const message = `MCP server "${server.name}" ${reason}`;
    sink.findings.push({ code: 'mcp-command-missing', severity: 'warning', message, path: server.source.path, toolId: id, kinds: ['mcp'] });
  }
}
