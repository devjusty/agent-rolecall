import { classify, type PackageSource } from '../catalog.js';
import type { Evidence, Tool } from '../model.js';

// Package names as package managers print them; Homebrew formulae may contain `+` (for example `gtk+3`).
export const PROBED_PACKAGE_NAME = /^[\w@./+-]{1,256}$/;
// npm/pnpm package names, which never contain `+`; used for names read from disk.
export const NODE_PACKAGE_NAME = /^[\w@./-]{1,256}$/;

export function validVersion(value: unknown): value is string | undefined {
  return value === undefined || (typeof value === 'string' && value.length <= 128);
}

type PackageOrigin = Pick<Evidence, 'path' | 'detector' | 'scope' | 'node'>;

// The installed-package Tool for a cataloged package, or undefined when the catalog does not recognize it.
export function packageTool(
  source: PackageSource,
  name: string,
  version: string | undefined,
  origin: PackageOrigin,
  installSource: string,
): Tool | undefined {
  const product = classify(source, name);
  if (!product) return undefined;
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    installed: true,
    footprint: false,
    // Same key order as before the extraction, so JSON reports are unchanged.
    evidence: [
      {
        path: origin.path,
        detector: origin.detector,
        confidence: 'confirmed',
        scope: origin.scope,
        kind: 'package',
        ...(origin.node ? { node: origin.node } : {}),
      },
    ],
    components: [],
    capabilities: [],
    version,
    installSources: [installSource],
  };
}
