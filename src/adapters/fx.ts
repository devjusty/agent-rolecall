import { isAbsolute, join, resolve } from 'node:path';
import type { Adapter, AdapterFinding, Evidence } from '../model.js';
import { agentAdapter } from './shared.js';

export const fxAdapter: Adapter = {
  id: 'fx',
  async scan(context) {
    const profile = context.env.FX_HOME && isAbsolute(context.env.FX_HOME) ? context.env.FX_HOME : join(context.home, '.fx');
    const projectSkills = join(context.cwd, '.fx', 'skills');
    const defaultProfileSkills = join(context.home, '.fx', 'skills');
    const includeProjectSkills = !(
      resolve(profile) !== resolve(join(context.home, '.fx')) && resolve(projectSkills) === resolve(defaultProfileSkills)
    );

    // Only fx-specific artifacts establish fx presence; shared conventions and the
    // bare `fx` binary (which collides with antonmedv/fx JSON viewer) only corroborate it.
    const primary = await agentAdapter('fx', 'fx', () => ({
      config: [
        { path: join(profile, 'settings.json'), scope: 'user' },
        { path: join(profile, 'mcp.json'), scope: 'user' },
        { path: join(context.cwd, '.fx.json'), scope: 'project' },
      ],
      plain: [{ path: join(profile, 'AGENTS.md'), scope: 'user' }],
      skills: [
        { path: join(profile, 'skills'), scope: 'user' },
        ...(includeProjectSkills ? [{ path: projectSkills, scope: 'project' as const }] : []),
      ],
      shared: {
        config: [{ path: join(context.cwd, '.mcp.json'), scope: 'project' }],
        plain: [{ path: join(context.cwd, 'AGENTS.md'), scope: 'project' }],
      },
    })).scan(context);

    const fxBins = await context.fs.findOnPath('fx', context);
    if (!primary.tools.length) {
      const ambiguous: AdapterFinding[] = fxBins.map(path => ({
        code: 'ambiguous-executable',
        severity: 'info',
        message: 'Executable fx found without fx agent configuration; could be antonmedv/fx JSON viewer',
        toolId: 'fx',
        path,
      }));
      return { tools: [], findings: [...primary.findings, ...ambiguous] };
    }

    // The bare `fx` executable only corroborates an fx found through its own files.
    const tool = primary.tools[0];
    tool.evidence.push(
      ...fxBins.map((path): Evidence => ({ path, scope: 'system', kind: 'executable', detector: 'fx', confidence: 'confirmed' })),
    );
    tool.installed ||= fxBins.length > 0;
    return { tools: [tool], findings: primary.findings };
  },
};
