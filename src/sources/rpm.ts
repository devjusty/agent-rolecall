import type { Adapter } from '../model.js';
import { packages } from './shared.js';

export const rpmAdapter: Adapter = {
  id: 'rpm',
  scan: context =>
    context.platform !== 'linux'
      ? Promise.resolve({ tools: [], findings: [] })
      : packages(
          context,
          'rpm',
          value => {
            if (!Array.isArray(value)) throw new Error('invalid');
            return value.map(line => {
              if (typeof line !== 'string') throw new Error('invalid');
              const parts = line.split('\t');
              if (parts.length !== 2) throw new Error('invalid');
              const [name, version] = parts;
              return { source: 'rpm' as const, name, version: version || undefined };
            });
          },
          stdout => stdout.split(/\r?\n/).filter(Boolean),
        ),
};
