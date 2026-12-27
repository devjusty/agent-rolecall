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
};
// Matches skills by name, or one skill by the path of its SKILL.md.
export type SkillRule = { name: string; enabled: boolean } | { path: string; enabled: boolean };
