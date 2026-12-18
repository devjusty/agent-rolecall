import type { Adapter } from '../model.js';
import { packages } from './shared.js';

export const pnpmAdapter: Adapter = {
  id: 'pnpm',
  scan: context =>
    packages(context, 'pnpm', value => {
      if (!Array.isArray(value)) throw new Error('invalid');
      return value.flatMap(group => {
        if (!group || typeof group !== 'object') throw new Error('invalid');
        const dependencies: unknown = group.dependencies;
        if (dependencies === undefined) return [];
        if (Array.isArray(dependencies))
          return dependencies.map(item => ({
            source: 'pnpm' as const,
            name: item?.name,
            version: item?.version,
          }));
        if (dependencies && typeof dependencies === 'object')
          return Object.entries(dependencies).map(([name, item]) => ({
            source: 'pnpm' as const,
            name,
            version: item && typeof item === 'object' ? (item as { version?: string }).version : undefined,
          }));
        throw new Error('invalid');
      });
    }),
};
