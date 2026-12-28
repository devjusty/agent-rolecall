import type { NodeOrigin } from './model.js';

// `nvm v18.19.0`, or `system` for the probed npm.
export function nodeLabel(node: NodeOrigin): string {
  return node.version ? `${node.manager} ${node.version}` : node.manager;
}
