import { join } from 'node:path';
import { agentAdapter } from './shared.js';

export const windsurfAdapter = agentAdapter('windsurf', 'Windsurf', context => ({
  executable: 'windsurf',
  config: [{ path: join(context.home, '.codeium', 'windsurf', 'mcp_config.json'), scope: 'user' }],
  plain: [{ path: join(context.home, '.codeium', 'windsurf', 'memories', 'global_rules.md'), scope: 'user' }],
  rules: [{ path: join(context.cwd, '.windsurf', 'rules'), scope: 'project' }],
}));
