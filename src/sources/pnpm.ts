import type { Adapter } from '../model.js';
import { packages } from './shared.js';

export const adapter: Adapter = {
  id: 'pnpm',
  scan: context => packages(context, 'pnpm', value => {
    if (!Array.isArray(value)) throw new Error('invalid');
    return value.flatMap(group => {
      if (!group || !Array.isArray(group.dependencies)) return [];
      return group.dependencies.map((item: { name: string; version?: string }) => ({ source: 'pnpm' as const, name: item.name, version: item.version }));
    });
  }),
};
