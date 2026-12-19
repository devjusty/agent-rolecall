import { isAbsolute, join, resolve } from 'node:path';
import type { Adapter, Finding } from '../model.js';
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
    })).scan(context);

    if (!primary.tools.length) {
      const fxBins = await context.fs.findOnPath('fx', context);
      const findings: Finding[] = [
        ...primary.findings,
        ...fxBins.map(path => ({
          code: 'ambiguous-executable',
          severity: 'info' as const,
          message: 'Executable fx found without fx agent configuration; could be antonmedv/fx JSON viewer',
          toolId: 'fx',
          path,
        })),
      ];
      return { tools: [], findings };
    }

    const corroborated = await agentAdapter('fx', 'fx', () => ({
      executable: 'fx',
      config: [{ path: join(context.cwd, '.mcp.json'), scope: 'project' }],
      plain: [{ path: join(context.cwd, 'AGENTS.md'), scope: 'project' }],
      skills: [
        { path: join(context.home, '.agents', 'skills'), scope: 'user' },
        { path: join(context.cwd, '.agents', 'skills'), scope: 'project' },
      ],
    })).scan(context);

    const tool = primary.tools[0];
    const extra = corroborated.tools[0];
    if (extra) {
      tool.evidence.push(...extra.evidence);
      tool.components.push(...extra.components);
      tool.capabilities = [...new Set([...tool.capabilities, ...extra.capabilities])].sort();
      tool.installed ||= extra.installed;
      tool.footprint ||= extra.footprint;
    }
    return { tools: [tool], findings: [...primary.findings, ...corroborated.findings] };
  },
};
