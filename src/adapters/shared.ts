import { join, basename, dirname, resolve, sep } from 'node:path';
import { parse as parseJsonc, type ParseError } from 'jsonc-parser';
import { parse as parseToml } from 'smol-toml';
import { installationStatus } from '../fs.js';
import type { Adapter, Component, Evidence, Finding, ScanContext, Tool } from '../model.js';

type Located = { path: string; scope: Evidence['scope'] };
export type Locations = {
  config: Located[];
  plain?: Located[];
  skills?: Located[];
  plugins?: Located[];
  hooks?: Located[];
  rules?: Located[];
  executable?: string;
};

function pluginIdentifier(value: unknown): string {
  if (typeof value !== 'string') return '[unverified plugin]';
  // `name@git+https://...` / `name@https://...`: keep only the name, never the URL.
  const name = value.replace(/@(?:git\+|https?:|ssh:|file:|github:).*$/i, '');
  return /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?:@[a-z0-9][a-z0-9._-]*)?$/i.test(name)
    ? name : '[unverified plugin]';
}

export function agentAdapter(id: string, name: string, locations: (context: ScanContext) => Locations): Adapter {
  return {
    id,
    async scan(context) {
      const found = locations(context);
      const evidence: Evidence[] = [];
      const components: Component[] = [];
      const capabilities = new Set<string>();
      const findings: Finding[] = [];
      const add = (path: string, scope: Evidence['scope'], kind: Evidence['kind']): Evidence => {
        const source: Evidence = { path, scope, kind, detector: id, confidence: 'confirmed' };
        evidence.push(source);
        return source;
      };
      if (found.executable) {
        for (const path of await context.fs.findOnPath(found.executable, context)) add(path, 'system', 'executable');
      }
      for (const location of found.config) {
        const text = await context.fs.readText(location.path);
        if (text.error) {
          findings.push({ code: 'unreadable-config', severity: 'warning', message: 'Configuration cannot be read', path: location.path, toolId: id });
          continue;
        }
        if (text.value === undefined) continue;
        const source = add(location.path, location.scope, 'config');
        components.push({ kind: 'config', name: basename(location.path), source });
        if (!text.value.trim()) {
          findings.push({ code: 'empty-config', severity: 'info', message: 'Configuration is empty', path: location.path, toolId: id });
          continue;
        }
        try {
          let data: unknown;
          if (location.path.endsWith('.toml')) data = parseToml(text.value);
          else {
            const errors: ParseError[] = [];
            data = parseJsonc(text.value, errors, { allowTrailingComma: true });
            if (errors.length) throw new Error('malformed');
          }
          if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('malformed');
          const object = data as Record<string, unknown>;
          if (id === 'claude-code' && object.hooks && typeof object.hooks === 'object' && !Array.isArray(object.hooks)) {
            for (const hookName of Object.keys(object.hooks)) {
              components.push({ kind: 'hook', name: hookName, source, status: 'unverified' });
              capabilities.add('hooks');
            }
          }
          if (id === 'cursor' && object.hooks && typeof object.hooks === 'object' && !Array.isArray(object.hooks)) {
            for (const hookName of Object.keys(object.hooks)) components.push({ kind: 'hook', name: hookName, source, status: 'unverified' });
            capabilities.add('hooks');
          }
          if (id === 'crush' && object.hooks && typeof object.hooks === 'object' && !Array.isArray(object.hooks)) {
            const supportedEvents = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest',
              'PermissionResult', 'SessionStart', 'SessionEnd', 'TurnStart', 'TurnEnd', 'StopFailure',
              'Interrupt', 'PreCompact', 'PostCompact'];
            for (const key of Object.keys(object.hooks)) {
              const event = supportedEvents.find(name =>
                name.toLowerCase() === key.replaceAll('_', '').toLowerCase());
              if (!event) continue;
              components.push({ kind: 'hook', name: event, source, status: 'unverified' });
              capabilities.add('hooks');
            }
          }
          if (id === 'gemini-cli' && object.hooks && typeof object.hooks === 'object' && !Array.isArray(object.hooks)) {
            const supportedEvents = new Set(['SessionStart', 'SessionEnd', 'BeforeAgent', 'AfterAgent',
              'BeforeModel', 'AfterModel', 'BeforeToolSelection', 'BeforeTool', 'AfterTool',
              'PreCompress', 'Notification']);
            for (const key of Object.keys(object.hooks)) {
              if (!supportedEvents.has(key)) continue;
              components.push({ kind: 'hook', name: key, source, status: 'unverified' });
              capabilities.add('hooks');
            }
          }
          if (id === 'antigravity' && basename(location.path) === 'hooks.json') {
            const supportedEvents = new Set(['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop']);
            const foundEvents = new Set<string>();
            for (const [key, value] of Object.entries(object)) {
              if (supportedEvents.has(key)) foundEvents.add(key);
              else if (value && typeof value === 'object' && !Array.isArray(value)) {
                for (const nestedKey of Object.keys(value)) {
                  if (supportedEvents.has(nestedKey)) foundEvents.add(nestedKey);
                }
              }
            }
            for (const event of foundEvents) {
              components.push({ kind: 'hook', name: event, source, status: 'unverified' });
              capabilities.add('hooks');
            }
          }
          if (location.path.endsWith('plugin.json')) {
             const pluginName = pluginIdentifier(object.name);
            components.push({ kind: 'plugin', name: pluginName, source, status: 'present' });
            capabilities.add('plugins');
          }
          if (id === 'claude-code' && object.enabledPlugins && typeof object.enabledPlugins === 'object' && !Array.isArray(object.enabledPlugins)) {
             for (const [pluginName, enabled] of Object.entries(object.enabledPlugins)) {
               if (enabled === true) {
                 components.push({ kind: 'plugin', name: pluginIdentifier(pluginName), source, status: 'unverified' });
                 capabilities.add('plugins');
               }
             }
          }
          if (id === 'opencode') {
            // V1 `plugin` (string | [name, options]) and V2 `plugins` (string | { package, options }).
            for (const list of [object.plugin, object.plugins]) {
              if (!Array.isArray(list)) continue;
              capabilities.add('plugins');
              for (const entry of list) {
                const spec = Array.isArray(entry) ? entry[0]
                  : entry && typeof entry === 'object' ? (entry as Record<string, unknown>).package : entry;
                if (typeof spec === 'string') components.push({ kind: 'plugin', name: pluginIdentifier(spec), source, status: 'unverified' });
              }
            }
          }
        } catch {
          findings.push({ code: 'malformed-config', severity: 'warning', message: 'Configuration is malformed', path: location.path, toolId: id });
        }
      }
      for (const location of found.plain || []) {
        const result = await context.fs.stat(location.path);
        if (result.value !== 'file') continue;
        const source = add(location.path, location.scope, 'config');
        components.push({ kind: 'config', name: basename(location.path), source });
      }
      type SkillCheck = { manifest: string; status: NonNullable<Component['status']> };
      // Returns the dir's own SKILL.md status, or 'container' after adding skills found beneath it.
      async function findSkills(path: string, source: Evidence, depth: number): Promise<SkillCheck | 'container'> {
        const manifest = join(path, 'SKILL.md');
        const own = await context.fs.stat(manifest);
        if (own.value === 'file') return { manifest, status: 'present' };
        const miss: SkillCheck = { manifest, status: own.error ? 'unverified' : 'missing' };
        if (depth === 0) return miss;
        const children = await context.fs.list(path);
        let any = false;
        for (const child of children.value || []) {
          const childPath = join(path, child);
          if ((await context.fs.stat(childPath)).value !== 'directory') continue;
          const result = await findSkills(childPath, source, depth - 1);
          if (result === 'container') { any = true; continue; }
          if (result.status !== 'present') continue;
          components.push({ kind: 'skill', name: child, source, referencedPath: result.manifest, status: 'present' });
          any = true;
        }
        return any ? 'container' : miss;
      }
      // Symlinked skills (e.g. ~/.claude/skills/x -> ../../.agents/skills/x). Links are never followed or read:
      // the raw target is resolved textually and only trusted inside known skill roots.
      const skillRoots = [join(context.home, '.agents', 'skills'), join(context.home, '.config', 'agents', 'skills'),
        join(context.cwd, '.agents', 'skills'), ...(found.skills || []).map(item => item.path)];
      const inRoots = (path: string): boolean => skillRoots.some(root => path === root || path.startsWith(root + sep));
      async function addLinkedSkills(directory: Located, source: Evidence): Promise<void> {
        for (const link of (await context.fs.links(directory.path)).value || []) {
          if (link.name.startsWith('.')) continue;
          const path = join(directory.path, link.name);
          const target = resolve(dirname(path), link.target);
          const manifest = join(target, 'SKILL.md');
          let status: NonNullable<Component['status']> = 'unverified';
          if (!inRoots(target)) {
            findings.push({ code: 'skill-link-outside-roots', severity: 'info', message: 'Skill link points outside known skill directories', path, toolId: id });
          } else if ((await context.fs.stat(target)).value === 'directory') {
            const result = await context.fs.stat(manifest);
            status = result.value === 'file' ? 'present' : result.error ? 'unverified' : 'missing';
          } else {
            // A target that is itself a link (chain) cannot be verified without following it.
            const chained = (await context.fs.links(dirname(target))).value?.some(item => item.name === basename(target));
            status = chained ? 'unverified' : 'missing';
          }
          components.push({ kind: 'skill', name: link.name, source, referencedPath: manifest, status, linkTarget: target });
          capabilities.add('skills');
        }
      }
      for (const [kind, directories] of [['skill', found.skills], ['plugin', found.plugins], ['hook', found.hooks], ['config', found.rules]] as const) {
        for (const directory of directories || []) {
          const listed = await context.fs.list(directory.path);
          if (listed.error) {
            findings.push({ code: 'unreadable-directory', severity: 'warning', message: `${kind} directory cannot be read`, path: directory.path, toolId: id });
            continue;
          }
          if (!listed.value) continue;
          const source = add(directory.path, directory.scope, 'directory');
          for (const entry of listed.value) {
             const path = join(directory.path, entry);
             const type = (await context.fs.stat(path)).value;
             if (kind === 'skill' && type !== 'directory') continue;
             if (kind === 'plugin' && id === 'gemini-cli' && type !== 'directory') continue;
             if (kind === 'config' && type !== 'file') continue;
             if (kind === 'skill') {
               // Skills are dirs with SKILL.md; a dir without one may be a container (synced/<uuid>/<skill>, .system/<skill>).
               const found = await findSkills(path, source, 3);
               if (found === 'container') { capabilities.add('skills'); continue; }
               if (entry.startsWith('.') && found.status !== 'present') continue;
               components.push({ kind, name: entry, source, referencedPath: found.manifest, status: found.status });
               capabilities.add('skills');
               continue;
             }
             components.push({ kind, name: entry, source, referencedPath: path, status: 'present' });
            if (kind !== 'config') capabilities.add(`${kind}s`);
          }
          if (kind === 'skill') await addLinkedSkills(directory, source);
        }
      }
      const tools: Tool[] = evidence.length ? [{
        id, name, category: 'agent', status: installationStatus(evidence), evidence, components,
        capabilities: [...capabilities].sort(), installSources: [],
      }] : [];
      return { tools, findings };
    },
  };
}

export type Probe = [path: string, scope: Evidence['scope'], type: 'file' | 'directory'];

// Developer-tool add-on detected only by on-disk footprint; executables/packages come from the catalog.
export function footprintAdapter(id: string, name: string, probes: (context: ScanContext) => Probe[]): Adapter {
  return {
    id,
    async scan(context) {
      const evidence: Evidence[] = [];
      for (const [path, scope, type] of probes(context)) {
        if ((await context.fs.stat(path)).value !== type) continue;
        evidence.push({ path, scope, kind: type === 'file' ? 'config' : 'directory', detector: id, confidence: 'confirmed' });
      }
      if (!evidence.length) return { tools: [], findings: [] };
      return { tools: [{ id, name, category: 'developer-tool', status: installationStatus(evidence),
        evidence, components: [], capabilities: [], installSources: [] }], findings: [] };
    },
  };
}
