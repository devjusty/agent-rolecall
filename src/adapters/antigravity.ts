import { join } from 'node:path';
import { agentAdapter } from './shared.js';

export const antigravityAdapter = agentAdapter('antigravity', 'Antigravity', context => {
  const configDir = join(context.home, '.gemini', 'config');
  const cliDir = join(context.home, '.gemini', 'antigravity-cli');
  const legacyDir = join(context.home, '.gemini', 'antigravity');
  return {
    executable: 'agy',
    config: [
      { path: join(cliDir, 'settings.json'), scope: 'user' },
      { path: join(configDir, 'config.json'), scope: 'user' },
      { path: join(configDir, 'mcp_config.json'), scope: 'user' },
      { path: join(context.cwd, '.agents', 'mcp_config.json'), scope: 'project' },
      { path: join(configDir, 'hooks.json'), scope: 'user' },
      { path: join(legacyDir, 'mcp_config.json'), scope: 'user' },
    ],
    skills: [
      { path: join(configDir, 'skills'), scope: 'user' },
      { path: join(cliDir, 'skills'), scope: 'user' },
    ],
    plugins: [{ path: join(configDir, 'plugins'), scope: 'user' }],
    rules: [{ path: join(configDir, 'rules'), scope: 'user' }],
  };
});
