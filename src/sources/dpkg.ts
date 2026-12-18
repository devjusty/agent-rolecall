import type { Adapter } from '../model.js';
import { packages } from './shared.js';

export const dpkgAdapter: Adapter = {
  id: 'dpkg',
  scan: context =>
    context.platform !== 'linux'
      ? Promise.resolve({ tools: [], findings: [] })
      : packages(
          context,
          'dpkg',
          value => {
            if (!Array.isArray(value)) throw new Error('invalid');
            return value.flatMap(line => {
              if (typeof line !== 'string') throw new Error('invalid');
              const parts = line.split('\t');
              if (parts.length !== 3) throw new Error('invalid');
              const [name, version, status] = parts;
              if (!status.startsWith('ii')) return [];
              return [{ source: 'dpkg' as const, name, version: version || undefined }];
            });
          },
          stdout => stdout.split(/\r?\n/).filter(Boolean),
        ),
};
