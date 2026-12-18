import type { Tool } from './model.js';

export type PackageSource = 'homebrew-formula' | 'homebrew-cask' | 'npm' | 'pnpm';
export type CatalogEntry = {
  id: string;
  name: string;
  category: Tool['category'];
  packages: Partial<Record<PackageSource, string[]>>;
  executables: string[];
};

export const catalog: CatalogEntry[] = [
  { id: 'herdr', name: 'Herdr', category: 'developer-tool', packages: { 'homebrew-formula': ['herdr'] }, executables: ['herdr'] },
  { id: 'agent-browser', name: 'Agent Browser', category: 'developer-tool', packages: { 'homebrew-formula': ['agent-browser'], npm: ['agent-browser'], pnpm: ['agent-browser'] }, executables: ['agent-browser'] },
  { id: 'claude-code', name: 'Claude Code', category: 'agent', packages: { npm: ['@anthropic-ai/claude-code'], pnpm: ['@anthropic-ai/claude-code'] }, executables: ['claude'] },
  { id: 'opencode', name: 'OpenCode', category: 'agent', packages: { npm: ['opencode-ai'], pnpm: ['opencode-ai'], 'homebrew-formula': ['opencode'] }, executables: ['opencode'] },
  { id: 'codex', name: 'Codex', category: 'agent', packages: { npm: ['@openai/codex'], pnpm: ['@openai/codex'], 'homebrew-cask': ['codex'] }, executables: ['codex'] },
  { id: 'cursor', name: 'Cursor', category: 'agent', packages: { 'homebrew-cask': ['cursor'] }, executables: ['cursor'] },
  { id: 'windsurf', name: 'Windsurf', category: 'agent', packages: { 'homebrew-cask': ['windsurf'] }, executables: ['windsurf'] },
  { id: 'cline', name: 'Cline', category: 'agent', packages: {}, executables: [] },
  { id: 'grok', name: 'Grok', category: 'agent', packages: {}, executables: [] },
  { id: 'devin', name: 'Devin', category: 'agent', packages: {}, executables: [] },
  { id: 'fx', name: 'fx', category: 'agent', packages: {}, executables: ['fx'] },
  { id: 'crush', name: 'Crush', category: 'agent', packages: { 'homebrew-formula': ['crush'], npm: ['@charmland/crush'], pnpm: ['@charmland/crush'] }, executables: ['crush'] },
];

export function classify(source: string, packageName: string): CatalogEntry | undefined {
  if (!['homebrew-formula', 'homebrew-cask', 'npm', 'pnpm'].includes(source)) return undefined;
  return catalog.find(entry => entry.packages[source as PackageSource]?.includes(packageName));
}
