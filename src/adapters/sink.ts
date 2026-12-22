import type { AdapterFinding, Component, Evidence } from '../model.js';

export type Located = { path: string; scope: Evidence['scope'] };
// Accumulator shared by the per-location scanners of one agent adapter run.
export type Sink = { evidence: Evidence[]; components: Component[]; capabilities: Set<string>; findings: AdapterFinding[] };
