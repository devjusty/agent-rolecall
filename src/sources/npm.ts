import type { Adapter } from '../model.js';
import { packages } from './shared.js';

export const npmAdapter: Adapter = {
  id: 'npm',
  scan: context =>
    packages(context, 'npm', value => {
      if (!value || typeof value !== 'object' || !('dependencies' in value)) throw new Error('invalid');
      const dependencies = (value as { dependencies: Record<string, { version?: string }> }).dependencies;
      return Object.entries(dependencies || {}).map(([name, metadata]) => ({ source: 'npm' as const, name, version: metadata?.version }));
    }),
};
