import { footprintAdapter, nearestConfig, workspaceDirs } from './shared.js';

const configFiles = ['.fallowrc.json', '.fallowrc.jsonc', 'fallow.toml', '.fallow.toml'];

// Fallow uses the nearest config from the current directory up to the repository root.
export const fallowAdapter = footprintAdapter('fallow', 'Fallow', async context =>
  nearestConfig(context, await workspaceDirs(context), configFiles),
);
