import { isAbsolute, join } from 'node:path';
import type { ScanContext } from '../model.js';
import { footprintAdapter, type Probe } from './shared.js';

// gastownhall/beads (`bd`): per-project issue tracker; database in .beads/ (or an absolute $BEADS_DIR). User-level
// files (docs/reference/configuration.md): legacy ~/.beads/, config.yaml in ~/.config/bd and the platform config
// folder, and the endpoint pin file beads/trusted-endpoints.json. Only presence is checked.
function configBases(context: ScanContext): string[] {
  const bases = [join(context.home, '.config')];
  const xdg = context.env.XDG_CONFIG_HOME;
  if (xdg && isAbsolute(xdg)) bases.push(xdg);
  if (context.platform === 'darwin') bases.push(join(context.home, 'Library', 'Application Support'));
  if (context.platform === 'win32' && context.env.APPDATA) bases.push(context.env.APPDATA);
  return [...new Set(bases)];
}

export const beadsAdapter = footprintAdapter('beads', 'Beads', context => [
  [
    context.env.BEADS_DIR && isAbsolute(context.env.BEADS_DIR) ? context.env.BEADS_DIR : join(context.cwd, '.beads'),
    'project',
    'directory',
  ],
  [join(context.home, '.beads'), 'user', 'directory'],
  ...configBases(context).flatMap((base): Probe[] => [
    [join(base, 'bd', 'config.yaml'), 'user', 'file'],
    [join(base, 'beads', 'trusted-endpoints.json'), 'user', 'file'],
  ]),
]);
