import { join } from 'node:path';
import type { ScanContext } from '../model.js';
import { agentAdapter } from './shared.js';
import type { Located } from './sink.js';

export function copilotHome(context: ScanContext): string {
  return context.env.COPILOT_HOME || join(context.home, '.copilot');
}

// Copilot customization files in a repository, read by Copilot in VS Code, the Copilot CLI and the cloud agent.
export function copilotProjectShared(context: ScanContext): { plain: Located[]; rules: Located[]; skills: Located[] } {
  const github = join(context.cwd, '.github');
  return {
    plain: [{ path: join(github, 'copilot-instructions.md'), scope: 'project' }],
    rules: [{ path: join(github, 'instructions'), scope: 'project' }],
    skills: [{ path: join(github, 'skills'), scope: 'project' }],
  };
}

// GitHub Copilot CLI. No `executable`: the bare `copilot` binary also names the unrelated AWS Copilot CLI.
export const copilotAdapter = agentAdapter('copilot-cli', 'GitHub Copilot CLI', context => {
  const user = copilotHome(context);
  return {
    config: [...['config.json', 'mcp-config.json', 'lsp-config.json'].map(file => ({ path: join(user, file), scope: 'user' as const }))],
    shared: { config: [{ path: join(context.cwd, '.mcp.json'), scope: 'project' }], ...copilotProjectShared(context) },
    skills: [{ path: join(user, 'skills'), scope: 'user' }],
    hooks: [{ path: join(user, 'hooks'), scope: 'user' }],
  };
});
