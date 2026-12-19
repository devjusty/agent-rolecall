import { join } from 'node:path';
import { footprintAdapter } from './shared.js';

export const fallowAdapter = footprintAdapter('fallow', 'Fallow', context =>
  ['.fallowrc.json', '.fallowrc.jsonc', 'fallow.toml', '.fallow.toml'].map(name => [join(context.cwd, name), 'project', 'file'] as const),
);
