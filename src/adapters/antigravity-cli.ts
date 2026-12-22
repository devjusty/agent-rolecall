import { join } from 'node:path';
import { antigravityShared } from './antigravity.js';
import { agentAdapter } from './shared.js';

// The Antigravity CLI (`agy`; cask `antigravity-cli` or the install script into ~/.local/bin), successor to Gemini CLI
// for consumer accounts. Its own files live in ~/.gemini/antigravity-cli; Gemini CLI's ~/.gemini files are gemini.ts.
export const antigravityCliAdapter = agentAdapter('antigravity-cli', 'Antigravity CLI', async context => {
  const cli = join(context.home, '.gemini', 'antigravity-cli');
  return {
    executable: 'agy',
    config: [
      { path: join(cli, 'settings.json'), scope: 'user' },
      { path: join(cli, 'keybindings.json'), scope: 'user' },
    ],
    skills: [{ path: join(cli, 'skills'), scope: 'user' }],
    data: [{ path: cli, scope: 'user' }],
    shared: await antigravityShared(context),
  };
});
