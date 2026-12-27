import type { AdapterFinding, Component, Evidence } from '../model.js';

export type Located = { path: string; scope: Evidence['scope'] };
// Accumulator shared by the per-location scanners of one agent adapter run.
export type Sink = {
  evidence: Evidence[];
  components: Component[];
  capabilities: Set<string>;
  findings: AdapterFinding[];
  // Skills the tool's configuration turns on or off, in file order; applied once every skill folder is scanned.
  skillRules?: SkillRule[];
  // The program of each MCP server that has one; read to check that it exists, never reported. `ownPath`: the server's
  // entry sets its own PATH.
  commands?: { server: Component; command: string; ownPath: boolean }[];
  // MCP servers a setting turns off by name; `file` limits it to servers declared in files of that name.
  offServers?: { name: string; file?: string }[];
  // On/off settings for plugins listed from their own manifests, by name.
  pluginStates?: Map<string, boolean>;
  // On/off lists for plugins that are off unless a list turns them on, by name.
  pluginLists?: { name: string; enabled: boolean; source: Evidence }[];
  // The last setting read that turns all hooks on or off.
  hooksOff?: { off: boolean; scope: Evidence['scope'] };
  // The folder the tool keys its per-project settings by, when that is not the current directory.
  projectRoot?: string;
};
// Matches skills by name, or one skill by the path of its SKILL.md.
export type SkillRule = { name: string; enabled: boolean } | { path: string; enabled: boolean };
