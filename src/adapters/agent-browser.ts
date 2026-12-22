import { join } from 'node:path';
import { footprintAdapter } from './shared.js';

// vercel-labs/agent-browser (cli/src/flags.rs): user folder ~/.agent-browser (config, downloaded browsers, session
// locks) and the project config ./agent-browser.json.
export const agentBrowserAdapter = footprintAdapter('agent-browser', 'Agent Browser', context => [
  [join(context.home, '.agent-browser'), 'user', 'directory'],
  [join(context.cwd, 'agent-browser.json'), 'project', 'file'],
]);
