import { isAbsolute, join } from 'node:path';
import { agentAdapter } from './shared.js';

// The Cursor terminal agent (`cursor-agent`, also installed as `agent`), now part of Grok Build. The bare `agent`
// name is too generic to check. Its own files are the CLI config; the MCP files are the desktop app's, read as shared.
export const cursorAgentAdapter = agentAdapter('cursor-agent', 'Grok Build Agent CLI (formerly Cursor CLI)', context => {
  const override = context.env.CURSOR_CONFIG_DIR;
  const user = override && isAbsolute(override) ? override : join(context.home, '.cursor');
  return {
    executable: 'cursor-agent',
    config: [
      { path: join(user, 'cli-config.json'), scope: 'user' },
      { path: join(context.cwd, '.cursor', 'cli.json'), scope: 'project' },
    ],
    shared: {
      config: [
        { path: join(context.home, '.cursor', 'mcp.json'), scope: 'user' },
        { path: join(context.cwd, '.cursor', 'mcp.json'), scope: 'project' },
      ],
    },
  };
});
