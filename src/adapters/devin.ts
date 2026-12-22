import { join } from 'node:path';
import { agentAdapter } from './shared.js';
import { codeiumChannels, devinConfigDir, devinProjectShared } from './windsurf.js';

// The Devin CLI (`devin`; Homebrew cask `devin-cli`). Project `.devin/` MCP, skills and rules are shared with Devin
// Desktop (windsurf.ts), so alone they show neither product; `.devin/config*.json` and `hooks.v1.json` are the CLI's.
export const devinAdapter = agentAdapter('devin', 'Devin CLI', async context => {
  const user = devinConfigDir(context);
  const project = join(context.cwd, '.devin');
  const shared = await devinProjectShared(context);
  const channels = codeiumChannels(context);
  return {
    executable: 'devin',
    config: [
      { path: join(user, 'config.json'), scope: 'user' },
      { path: join(user, 'mcp_config.json'), scope: 'user' },
      ...['config.json', 'config.local.json', 'hooks.v1.json'].map(file => ({ path: join(project, file), scope: 'project' as const })),
    ],
    plain: [{ path: join(context.home, '.devin', 'global_rules.md'), scope: 'user' }],
    rules: [{ path: join(context.home, '.devin', 'rules'), scope: 'user' }],
    skills: [{ path: join(user, 'skills'), scope: 'user' }],
    // Subagent profiles (no component kind for subagents yet): presence only.
    data: [{ path: join(project, 'agents'), scope: 'project' }],
    // Besides the project files both products read, the CLI imports Devin Desktop's per-channel MCP servers and skills.
    shared: {
      ...shared,
      config: [...shared.config, ...channels.map(dir => ({ path: join(dir, 'mcp_config.json'), scope: 'user' as const }))],
      skills: [...shared.skills, ...channels.map(dir => ({ path: join(dir, 'skills'), scope: 'user' as const }))],
    },
  };
});
