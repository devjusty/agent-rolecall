import { join } from 'node:path';
import { copilotHome, copilotProjectShared } from './copilot.js';
import { agentAdapter } from './shared.js';
import { vscodeHosts } from './vscode.js';

// GitHub Copilot Chat, built into VS Code and VS Code Insiders. The extension ships with the editor, so its presence
// says nothing; its own files are the state folder it writes once used and the user prompts folder (prompt,
// instruction and custom agent files). MCP servers in VS Code's mcp.json stay under the VS Code entries.
export const vscodeCopilotAdapter = agentAdapter('vscode-copilot', 'GitHub Copilot in VS Code', context => {
  const users = vscodeHosts(context).map(host => host.root);
  const project = copilotProjectShared(context);
  return {
    config: [],
    data: users.flatMap(user => [
      { path: join(user, 'globalStorage', 'github.copilot-chat'), scope: 'user' as const },
      { path: join(user, 'prompts'), scope: 'user' as const },
    ]),
    shared: {
      ...project,
      // Personal skills are shared with the Copilot CLI, which owns ~/.copilot.
      skills: [{ path: join(copilotHome(context), 'skills'), scope: 'user' }, ...project.skills],
      plain: [...project.plain, { path: join(context.cwd, 'AGENTS.md'), scope: 'project' }],
    },
  };
});
