import type { Evidence, NodeInstall, NodeOrigin, Tool } from './model.js';

// `nvm v18.19.0`, or `system` for the probed npm.
export function nodeLabel(node: NodeOrigin | NodeInstall): string {
  return node.version ? `${node.manager} ${node.version}` : node.manager;
}

type NodePackage = Evidence & { node: NodeOrigin };

// A tool's npm packages when every package found for it is in a Node.js install known not to be on PATH; else none.
// A launcher found for such a tool belongs to another install, so these packages do not tell its version.
export function offPathPackages(tool: Tool): NodePackage[] {
  const packages = tool.evidence.filter(item => item.kind === 'package' || item.node);
  const offPath = packages.filter((item): item is NodePackage => item.node?.active === false);
  return offPath.length === packages.length ? offPath : [];
}

export const hasLauncher = (tool: Tool): boolean => tool.evidence.some(item => item.kind === 'executable');
