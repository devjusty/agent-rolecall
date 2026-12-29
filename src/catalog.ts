import type { Tool } from './model.js';

export type PackageSource = 'homebrew-formula' | 'homebrew-cask' | 'npm' | 'pnpm' | 'dpkg' | 'rpm';
type CatalogEntry = {
  id: string;
  name: string;
  category: Tool['category'];
  // Set when the tool also belongs to the other category; reports list it once and both tool flags include it.
  alsoCategory?: Tool['category'];
  packages: Partial<Record<PackageSource, string[]>>;
  executables: string[];
};

export const catalog: CatalogEntry[] = [
  {
    id: 'copilot-cli',
    name: 'GitHub Copilot CLI',
    category: 'agent',
    packages: { npm: ['@github/copilot'], pnpm: ['@github/copilot'], 'homebrew-cask': ['copilot-cli'] },
    executables: [],
  },
  // Built into VS Code: no package or launcher of its own.
  { id: 'vscode-copilot', name: 'GitHub Copilot in VS Code', category: 'agent', packages: {}, executables: [] },
  { id: 'goose', name: 'Goose', category: 'agent', packages: { 'homebrew-formula': ['block-goose-cli'] }, executables: [] },
  {
    id: 'amp',
    name: 'Amp',
    category: 'agent',
    packages: { npm: ['@sourcegraph/amp', '@ampcode/cli'], pnpm: ['@sourcegraph/amp', '@ampcode/cli'] },
    executables: ['amp'],
  },
  { id: 'kiro', name: 'Kiro', category: 'agent', packages: {}, executables: ['kiro-cli'] },
  {
    id: 'warp',
    name: 'Warp',
    category: 'agent',
    alsoCategory: 'developer-tool',
    packages: {
      'homebrew-cask': ['warp', 'warp@preview', 'warp-agent-cli', 'oz', 'oz@preview'],
      dpkg: ['warp-terminal', 'oz-stable', 'oz-preview'],
      rpm: ['warp-terminal', 'oz-stable', 'oz-preview'],
    },
    // Its `oz` and `warp` commands are not listed: both names are too generic to be evidence on PATH.
    executables: ['warp-terminal', 'oz-preview'],
  },
  { id: 'herdr', name: 'Herdr', category: 'developer-tool', packages: { 'homebrew-formula': ['herdr'] }, executables: ['herdr'] },
  {
    id: 'agent-browser',
    name: 'Agent Browser',
    category: 'developer-tool',
    packages: { 'homebrew-formula': ['agent-browser'], npm: ['agent-browser'], pnpm: ['agent-browser'] },
    executables: ['agent-browser'],
  },
  {
    id: 'oh-my-openagent',
    name: 'Oh My OpenAgent (OmO)',
    category: 'developer-tool',
    packages: {
      npm: ['omo-ai', 'oh-my-openagent', 'oh-my-opencode'],
      pnpm: ['omo-ai', 'oh-my-openagent', 'oh-my-opencode'],
    },
    // `omo` is the native binary and the omo-ai launcher; the unrelated npm package `omo` (2022) also installs one.
    executables: ['omo', 'oh-my-openagent', 'oh-my-opencode', 'omo-agent-toolkit', 'lazycodex', 'lazycodex-ai'],
  },
  {
    id: '9router',
    name: '9Router',
    category: 'developer-tool',
    packages: { npm: ['9router'], pnpm: ['9router'] },
    executables: ['9router'],
  },
  { id: 'headroom', name: 'Headroom', category: 'developer-tool', packages: {}, executables: ['headroom'] },
  {
    id: 'headroom-desktop',
    name: 'Headroom Desktop',
    category: 'developer-tool',
    packages: { 'homebrew-cask': ['headroom'], dpkg: ['headroom'] },
    executables: ['headroom-desktop'],
  },
  { id: 'archon', name: 'Archon', category: 'developer-tool', packages: { 'homebrew-formula': ['archon'] }, executables: ['archon'] },
  {
    id: 'beads',
    name: 'Beads',
    category: 'developer-tool',
    packages: { 'homebrew-formula': ['beads'], npm: ['@beads/bd'], pnpm: ['@beads/bd'] },
    // Homebrew installs `beads` with `bd` as a link to it; npm and the install script install `bd`.
    executables: ['bd', 'beads'],
  },
  {
    id: 'gsd-core',
    name: 'GSD Core',
    category: 'developer-tool',
    packages: { npm: ['@opengsd/gsd-core'], pnpm: ['@opengsd/gsd-core'] },
    // The package's bin entries; usually run through npx, so rarely on PATH.
    executables: ['gsd-core', 'gsd-tools', 'gsd-mcp-server', 'gsd_run'],
  },
  {
    id: 'react-doctor',
    name: 'React Doctor',
    category: 'developer-tool',
    packages: { npm: ['react-doctor'], pnpm: ['react-doctor'] },
    executables: ['react-doctor'],
  },
  {
    id: 'ollama',
    name: 'Ollama',
    category: 'developer-tool',
    packages: { 'homebrew-formula': ['ollama'], 'homebrew-cask': ['ollama-app', 'ollama-binary'] },
    executables: ['ollama'],
  },
  {
    id: 'vscode',
    name: 'Visual Studio Code',
    category: 'developer-tool',
    packages: { 'homebrew-cask': ['visual-studio-code'], dpkg: ['code'], rpm: ['code'] },
    executables: ['code'],
  },
  {
    id: 'vscode-insiders',
    name: 'Visual Studio Code Insiders',
    category: 'developer-tool',
    packages: { 'homebrew-cask': ['visual-studio-code@insiders'], dpkg: ['code-insiders'], rpm: ['code-insiders'] },
    executables: ['code-insiders'],
  },
  { id: 'lm-studio', name: 'LM Studio', category: 'developer-tool', packages: { 'homebrew-cask': ['lm-studio'] }, executables: ['lms'] },
  {
    id: 'ecc',
    name: 'ECC',
    category: 'developer-tool',
    packages: { npm: ['ecc-universal'], pnpm: ['ecc-universal'] },
    // The package's bin entries, except the bare `ecc` (too generic).
    executables: ['ecc-install', 'ecc-universal', 'ecc-control-pane', 'ecc-memory-mcp', 'ecc-plan-canvas', 'ecc-ui-canvas'],
  },
  {
    id: 'coderabbit',
    name: 'CodeRabbit CLI',
    category: 'developer-tool',
    packages: { 'homebrew-cask': ['coderabbit'] },
    // Its `cr` alias is not checked: the name is too short to be distinctive.
    executables: ['coderabbit'],
  },
  {
    id: 'caveman',
    name: 'Caveman',
    category: 'developer-tool',
    packages: { npm: ['@caveman-ai/cli'], pnpm: ['@caveman-ai/cli'] },
    executables: ['caveman'],
  },
  {
    id: 'fabric',
    name: 'Fabric',
    category: 'developer-tool',
    packages: { 'homebrew-formula': ['fabric-ai'] },
    executables: ['fabric', 'fabric-ai'],
  },
  {
    id: 'fallow',
    name: 'Fallow',
    category: 'developer-tool',
    packages: { npm: ['fallow'], pnpm: ['fallow'] },
    executables: ['fallow'],
  },
  {
    id: 'impeccable',
    name: 'Impeccable',
    category: 'developer-tool',
    packages: { npm: ['impeccable'], pnpm: ['impeccable'] },
    executables: ['impeccable'],
  },
  {
    id: 'promptfoo',
    name: 'Promptfoo',
    category: 'developer-tool',
    packages: { 'homebrew-formula': ['promptfoo'], npm: ['promptfoo'], pnpm: ['promptfoo'] },
    executables: ['promptfoo'],
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    category: 'agent',
    packages: {
      npm: ['@anthropic-ai/claude-code'],
      pnpm: ['@anthropic-ai/claude-code'],
      'homebrew-cask': ['claude-code', 'claude-code@latest'],
      dpkg: ['claude-code'],
      rpm: ['claude-code'],
    },
    executables: ['claude'],
  },
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    category: 'agent',
    packages: { 'homebrew-cask': ['claude'], dpkg: ['claude-desktop'] },
    executables: ['claude-desktop'],
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    category: 'agent',
    // V1 is `opencode-ai` and the `opencode` formula; V2 is `@opencode/cli` and `opencode-v2`.
    packages: {
      npm: ['@opencode/cli', 'opencode-ai'],
      pnpm: ['@opencode/cli', 'opencode-ai'],
      'homebrew-formula': ['opencode', 'opencode-v2'],
    },
    executables: ['opencode', 'opencode2'],
  },
  {
    id: 'opencode-desktop',
    name: 'OpenCode Desktop',
    category: 'agent',
    packages: { 'homebrew-cask': ['opencode-desktop'] },
    executables: [],
  },
  {
    id: 'codex',
    name: 'Codex',
    category: 'agent',
    packages: { npm: ['@openai/codex'], pnpm: ['@openai/codex'], 'homebrew-cask': ['codex'] },
    executables: ['codex'],
  },
  {
    id: 'cursor',
    name: 'Grok Build (formerly Cursor)',
    category: 'agent',
    alsoCategory: 'developer-tool',
    packages: { 'homebrew-cask': ['grok-build-app', 'cursor'], dpkg: ['cursor'], rpm: ['cursor'] },
    executables: ['cursor', 'grok-build'],
  },
  {
    id: 'cursor-agent',
    name: 'Grok Build Agent CLI (formerly Cursor CLI)',
    category: 'agent',
    packages: { 'homebrew-cask': ['cursor-cli'] },
    executables: ['cursor-agent'],
  },
  {
    id: 'windsurf',
    name: 'Devin Desktop (formerly Windsurf)',
    category: 'agent',
    alsoCategory: 'developer-tool',
    packages: {
      'homebrew-cask': ['devin-desktop', 'devin-desktop@next', 'windsurf'],
      dpkg: ['devin-desktop', 'windsurf'],
      rpm: ['devin-desktop', 'windsurf'],
    },
    executables: ['devin-desktop', 'windsurf'],
  },
  { id: 'cline', name: 'Cline', category: 'agent', packages: {}, executables: [] },
  {
    id: 'grok',
    name: 'Grok Build CLI',
    category: 'agent',
    packages: { npm: ['@xai-official/grok'], pnpm: ['@xai-official/grok'], 'homebrew-cask': ['grok-build'] },
    executables: ['grok'],
  },
  { id: 'devin', name: 'Devin CLI', category: 'agent', packages: { 'homebrew-cask': ['devin-cli'] }, executables: ['devin'] },
  { id: 'fx', name: 'fx', category: 'agent', packages: { 'homebrew-formula': ['fx-agent'] }, executables: ['fx'] },
  {
    id: 'crush',
    name: 'Crush',
    category: 'agent',
    packages: { 'homebrew-formula': ['crush'], npm: ['@charmland/crush'], pnpm: ['@charmland/crush'] },
    executables: ['crush'],
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI',
    category: 'agent',
    packages: { 'homebrew-formula': ['gemini-cli'], npm: ['@google/gemini-cli'], pnpm: ['@google/gemini-cli'] },
    executables: ['gemini'],
  },
  {
    id: 'antigravity',
    name: 'Antigravity app (2.0, or IDE before 2.0)',
    category: 'agent',
    packages: { 'homebrew-cask': ['antigravity'], dpkg: ['antigravity'], rpm: ['antigravity'] },
    executables: ['antigravity'],
  },
  {
    id: 'antigravity-ide',
    name: 'Antigravity IDE',
    category: 'agent',
    packages: { 'homebrew-cask': ['antigravity-ide'] },
    executables: ['antigravity-ide', 'agy-ide'],
  },
  {
    id: 'antigravity-cli',
    name: 'Antigravity CLI',
    category: 'agent',
    packages: { 'homebrew-cask': ['antigravity-cli'] },
    executables: ['agy'],
  },
];

export function classify(source: string, packageName: string): CatalogEntry | undefined {
  if (!['homebrew-formula', 'homebrew-cask', 'npm', 'pnpm', 'dpkg', 'rpm'].includes(source)) return undefined;
  return catalog.find(entry => entry.packages[source as PackageSource]?.includes(packageName));
}
