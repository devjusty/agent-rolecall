import { basename, join } from 'node:path';
import { evidencePresence } from '../fs.js';
import type { Adapter, Evidence, ScanContext, Tool } from '../model.js';
import { addMcpServers } from './config-parsers.js';
import { checkMcpCommands } from './mcp-commands.js';
import { parseConfigObject } from './shared.js';
import type { Sink } from './sink.js';

type VscodeHost = { id: 'vscode' | 'vscode-insiders'; name: string; root: string };

export function vscodeHosts(context: ScanContext): VscodeHost[] {
  let base: string;
  if (context.platform === 'darwin') base = join(context.home, 'Library', 'Application Support');
  else if (context.platform === 'win32') {
    if (!context.env.APPDATA) return [];
    base = context.env.APPDATA;
  } else if (context.platform === 'linux') {
    base = context.env.XDG_CONFIG_HOME || join(context.home, '.config');
  } else return [];

  return [
    { id: 'vscode', name: 'Visual Studio Code', root: join(base, 'Code', 'User') },
    { id: 'vscode-insiders', name: 'Visual Studio Code Insiders', root: join(base, 'Code - Insiders', 'User') },
  ];
}

export const vscodeAdapter: Adapter = {
  id: 'vscode',
  async scan(context) {
    const tools: Tool[] = [];
    const findings = [];
    const hosts = vscodeHosts(context);
    const stable = hosts.find(host => host.id === 'vscode');

    for (const host of hosts) {
      const sink: Sink = { evidence: [], components: [], capabilities: new Set(), findings: [] };
      const scanConfig = async (path: string, scope: Evidence['scope'], profile?: string): Promise<void> => {
        const result = await context.fs.readText(path);
        if (result.error) {
          sink.findings.push({
            code: 'unreadable-config',
            kinds: ['mcp'],
            severity: 'warning',
            message: 'Configuration cannot be read',
            path,
            toolId: host.id,
          });
          return;
        }
        if (result.value === undefined) return;
        const source: Evidence = { path, scope, kind: 'config', role: 'config', detector: host.id, confidence: 'confirmed' };
        sink.evidence.push(source);
        sink.components.push({ kind: 'config', name: basename(path), source });
        if (!result.value.trim()) {
          sink.findings.push({
            code: 'empty-config',
            kinds: ['mcp'],
            severity: 'info',
            message: 'Configuration is empty',
            path,
            toolId: host.id,
          });
          return;
        }
        try {
          const object = parseConfigObject(path, result.value);
          const servers = object.servers;
          if (servers && typeof servers === 'object' && !Array.isArray(servers)) {
            addMcpServers(sink, source, servers as Record<string, unknown>, profile);
          }
        } catch {
          sink.findings.push({
            code: 'malformed-config',
            kinds: ['mcp'],
            severity: 'warning',
            message: 'Configuration is malformed',
            path,
            toolId: host.id,
          });
        }
      };

      const profilesRoot = join(host.root, 'profiles');
      const profiles = await context.fs.list(profilesRoot);
      if (profiles.error) {
        sink.findings.push({
          code: 'unreadable-directory',
          kinds: ['mcp'],
          severity: 'warning',
          message: 'VS Code profiles directory cannot be read',
          path: profilesRoot,
          toolId: host.id,
        });
      }
      await scanConfig(join(host.root, 'mcp.json'), 'user', 'default');
      for (const profile of profiles.value || []) {
        if ((await context.fs.stat(join(profilesRoot, profile))).value !== 'directory') continue;
        await scanConfig(join(profilesRoot, profile, 'mcp.json'), 'user', profile);
      }

      if (host.id === stable?.id) await scanConfig(join(context.cwd, '.vscode', 'mcp.json'), 'project');
      await checkMcpCommands(host.id, context, sink);
      findings.push(...sink.findings);
      if (!sink.evidence.length) continue;
      tools.push({
        id: host.id,
        name: host.name,
        category: 'developer-tool',
        ...evidencePresence(sink.evidence),
        evidence: sink.evidence,
        components: sink.components,
        capabilities: [...sink.capabilities].sort(),
        installSources: [],
      });
    }
    return { tools, findings };
  },
};
