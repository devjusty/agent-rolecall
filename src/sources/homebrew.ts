import type { Adapter } from '../model.js';
import { packages } from './shared.js';

export const homebrewAdapter: Adapter = {
  id: 'homebrew',
  scan: context =>
    packages(context, 'homebrew', value => {
      if (!value || typeof value !== 'object') throw new Error('invalid');
      const data = value as {
        formulae?: { name: string; installed?: { version: string }[] }[];
        casks?: { token: string; installed?: string }[];
      };
      if (!Array.isArray(data.formulae) || !Array.isArray(data.casks)) throw new Error('invalid');
      return [
        ...data.formulae
          .filter(item => item.installed?.length)
          .map(item => ({ source: 'homebrew-formula' as const, name: item.name, version: item.installed?.[0]?.version })),
        ...data.casks
          .filter(item => item.installed)
          .map(item => ({ source: 'homebrew-cask' as const, name: item.token, version: item.installed })),
      ];
    }),
};
