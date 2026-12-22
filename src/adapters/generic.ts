import { join } from 'node:path';
import { catalog } from '../catalog.js';
import type { Adapter, AdapterFinding, Tool } from '../model.js';
import { agentAdapter } from './shared.js';

export const genericAdapter: Adapter = {
  id: 'generic',
  async scan(context) {
    const tools: Tool[] = [];
    const findings: AdapterFinding[] = [];
    for (const entry of catalog.filter(item => item.category === 'developer-tool')) {
      const paths = (await Promise.all(entry.executables.map(name => context.fs.findOnPath(name, context)))).flat();
      if (!paths.length) continue;
      tools.push({
        id: entry.id,
        name: entry.name,
        category: 'developer-tool',
        installed: true,
        footprint: false,
        evidence: paths.map(path => ({ path, detector: 'path', scope: 'system', confidence: 'confirmed', kind: 'executable' })),
        components: [],
        capabilities: [],
        installSources: [],
      });
    }
    // Shared skill roots read by several agents; reported unattributed so no single agent is credited.
    const shared = await agentAdapter('generic', 'Unattributed agent resources', () => ({
      config: [],
      skills: [
        { path: join(context.home, '.agents', 'skills'), scope: 'user' },
        { path: join(context.home, '.config', 'agents', 'skills'), scope: 'user' },
        { path: join(context.cwd, '.agents', 'skills'), scope: 'project' },
      ],
    })).scan(context);
    for (const tool of shared.tools) {
      for (const item of tool.evidence) item.confidence = 'inferred';
      tools.push(tool);
    }
    findings.push(...shared.findings);
    return { tools, findings };
  },
};
