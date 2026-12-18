import { join } from 'node:path';
import { catalog } from '../catalog.js';
import type { Adapter, Evidence, Tool, Component } from '../model.js';

export const adapter: Adapter = {
  id: 'generic',
  async scan(context) {
    const tools: Tool[] = [];
    for (const entry of catalog.filter(item => item.category === 'developer-tool')) {
      const paths = (await Promise.all(entry.executables.map(name => context.fs.findOnPath(name, context)))).flat();
      if (!paths.length) continue;
      tools.push({ id: entry.id, name: entry.name, category: 'developer-tool', status: 'installed',
        evidence: paths.map(path => ({ path, detector: 'path', scope: 'system', confidence: 'confirmed', kind: 'executable' })),
        components: [], capabilities: [], installSources: [] });
    }
    const directory = join(context.cwd, '.agents', 'skills');
    const listed = await context.fs.list(directory);
    if (listed.value?.length) {
      const source: Evidence = { path: directory, detector: 'generic', confidence: 'inferred', scope: 'project', kind: 'directory' };
      const components: Component[] = listed.value.map(name => ({ kind: 'skill', name, source,
        referencedPath: join(directory, name), status: 'unverified' }));
      tools.push({ id: 'generic', name: 'Unattributed agent resources', category: 'agent', status: 'footprint',
        evidence: [source], components, capabilities: [], installSources: [] });
    }
    return { tools, findings: [] };
  },
};
