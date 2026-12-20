# Agent LSP Server Inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Behind an opt-in `--lsp` flag, report the LSP servers each supported agent is configured to use, as `lsp` components on that agent.

**Architecture:** A new `lspAdapter` (`src/adapters/lsp.ts`, Claude plugin resolution in `src/adapters/lsp-claude.ts`) reads each agent's documented LSP files and emits tools carrying the agent's existing `id`, so `scan()` merges the components onto the agent. `src/cli.ts` appends `lspAdapter` to the adapter list only when `--lsp` is set, so default runs never execute it. Renderers show the components like MCP.

**Tech Stack:** TypeScript (ESM, Node >=22), `node:test`, `jsonc-parser` via existing `parseConfigObject`.

**Spec:** `docs/superpowers/specs/2026-12-19-lsp-inventory-design.md`

## Global Constraints

- Without `--lsp`, reports are unchanged in every format: no `lsp` components, no new evidence paths, no new findings, no new capabilities.
- Only server names (config keys, Kiro language IDs) reach the report. Never `command`, `args`, `env`, `initializationOptions`, `settings`, paths inside entries, or parser error text.
- All reads go through `ctx.fs` (`ReadonlyFs`); no exec; no symlinks followed.
- `schemaVersion` stays `1`. Exit codes unchanged (`--lsp` is valid usage).
- Skip an entry whose value is not an object, or has `disabled: true`.
- Files the agent adapters already read (`shared`) yield no evidence and no findings from the LSP adapter; LSP-only files yield evidence (`kind: 'config'`, `role: 'config'`, `detector: 'lsp'`, `confidence: 'confirmed'`) and the generic `unreadable-config`/`malformed-config` warnings, same messages as `scanConfig` in `src/adapters/shared.ts`.
- Capability `lsp-servers` on a tool with at least one `lsp` component.
- Adapter export named `lspAdapter` (no bare `adapter`; fallow flags duplicates).
- Commit only after `npm test` passes; fallow's pre-commit gate must pass.

## Review Focus

1. A malformed shared file (e.g. `opencode.json`) under `--lsp` must still give exactly one `malformed-config` finding, not two. Test in Task 1.
2. A Claude plugin enabled at user scope but set `false` in `.claude/settings.json` must yield no component. Test in Task 2.
3. An `installPath` in `installed_plugins.json` outside the plugins cache root (e.g. `/etc`, or `../` escaping) must be ignored, not read. Test in Task 2.
4. LSP entries containing secrets in `env`/`command` must not appear in JSON, Markdown, or HTML output. Test in Task 3.
5. `--lsp --skills` must show the plain skills view with no LSP lines. Test in Task 3.

---

### Task 1: `lsp` component kind and the LSP adapter for OpenCode, Crush, Copilot CLI and Kiro

**Files:**

- Modify: `src/model.ts:14` (add `'lsp'` to `Component['kind']`)
- Modify: `src/adapters/crush.ts` (export `crushUserDir`), `src/adapters/copilot.ts` (export `copilotHome`)
- Create: `src/adapters/lsp.ts`
- Test: `test/lsp.test.ts` (copy the `fixture()` helper pattern from `test/adapters.test.ts:46-68`)

**Interfaces:**

- Produces:
  - `export function crushUserDir(context: ScanContext): string` – `<XDG_CONFIG_HOME if absolute, else ~/.config>/crush`; `crushAdapter` uses it.
  - `export function copilotHome(context: ScanContext): string` – `COPILOT_HOME || ~/.copilot`; `copilotAdapter` uses it.
  - `export type LspFile = { toolId: string; toolName: string; path: string; scope: Evidence['scope']; shared: boolean; servers: (object: Record<string, unknown>) => unknown }` in `src/adapters/lsp.ts`.
  - `export function addLspServers(sink: Sink, source: Evidence, servers: unknown): void` – pushes `{ kind: 'lsp', name, source }` per object entry not `disabled: true`; no-op when `servers` is not a plain object.
  - `export async function readLspFile(context: ScanContext, file: LspFile, sink: Sink): Promise<void>` – reads, parses with `parseConfigObject`, applies the shared/LSP-only evidence and finding rule, calls `addLspServers`.
  - `export const lspAdapter: Adapter` (`id: 'lsp'`) – groups sinks by `toolId`; emits one tool per `toolId` that has components or evidence: `{ id, name: toolName, category: 'agent', installed: false, footprint: evidence.length > 0, evidence, components, capabilities: components.length ? ['lsp-servers'] : [], installSources: [] }`.

File table (values from the spec):

| toolId / toolName                    | path                                                         | scope   | shared                                                            | servers        |
| ------------------------------------ | ------------------------------------------------------------ | ------- | ----------------------------------------------------------------- | -------------- |
| `opencode` / `OpenCode`              | `~/.config/opencode/opencode.json`, `opencode.jsonc`         | user    | true                                                              | `o.lsp`        |
| same                                 | `<cwd>/opencode.json(c)`, `<cwd>/.opencode/opencode.json(c)` | project | true (all six OpenCode paths are already in `opencode.ts` config) | `o.lsp`        |
| `crush` / `Crush`                    | `crushUserDir()/crush.json`                                  | user    | true                                                              | `o.lsp`        |
| same                                 | `<cwd>/.crush.json`, `<cwd>/crush.json`                      | project | true                                                              | `o.lsp`        |
| `copilot-cli` / `GitHub Copilot CLI` | `copilotHome()/lsp-config.json`                              | user    | true                                                              | `o.lspServers` |
| same                                 | `<cwd>/.github/lsp.json`                                     | project | false                                                             | `o.lspServers` |
| `kiro` / `Kiro`                      | `<cwd>/.kiro/settings/lsp.json`                              | project | false                                                             | `o.languages`  |

`opencode.lsp` set to a boolean yields no components.

- [ ] **Step 1: Write the failing tests** in `test/lsp.test.ts`:
  - `lsp adapter reads OpenCode user and project lsp maps`: user `opencode.json` with `lsp: { gopls: { command: ['gopls'] }, eslint: { disabled: true }, bad: 'x' }`, project `.opencode/opencode.json` with `lsp: { pyright: { command: ['pyright-langserver','--stdio'], env: { TOKEN: 'sk-secret' } } }`. Assert the `opencode` tool has components `[{kind:'lsp',name:'gopls',scope:'user'},{kind:'lsp',name:'pyright',scope:'project'}]` (compare `kind`, `name`, `source.scope`), capability `lsp-servers`, and `JSON.stringify(result)` does not include `sk-secret` or `pyright-langserver`.
  - `lsp adapter ignores boolean opencode lsp`: `lsp: true` gives no `opencode` tool.
  - `lsp adapter reads Crush, Copilot and Kiro keys`: Crush `crush.json` `lsp: { gopls: {} }` under `XDG_CONFIG_HOME=<home>/xdg` (absolute), Copilot `~/.copilot/lsp-config.json` `lspServers: { ts: {} }` and `.github/lsp.json` `lspServers: { rust: {} }`, Kiro `.kiro/settings/lsp.json` `languages: { typescript: {} }`. Assert names and scopes per tool.
  - `lsp adapter adds evidence only for LSP-only files`: the Copilot tool's evidence paths equal `[<cwd>/.github/lsp.json]`; the OpenCode tool from the first test has `evidence: []` and `footprint: false`.
  - `malformed shared file gives one finding with --lsp`: write `opencode.json` as `{`; run `scan(ctx, [opencodeAdapter, lspAdapter])`; assert exactly one finding with code `malformed-config` and that path. Malformed `.kiro/settings/lsp.json` gives one `malformed-config` from `lspAdapter`.

- [ ] **Step 2: Run to verify failure**

Run: `npm run build && node --test dist/test/lsp.test.js`
Expected: build FAILS (cannot find `../src/adapters/lsp.js`).

- [ ] **Step 3: Implement** the Produces items above. `crushAdapter`/`copilotAdapter` switch to the new helpers without changing behavior.

- [ ] **Step 4: Run all tests**

Run: `npm test`
Expected: all pass, including existing Crush and Copilot tests.

- [ ] **Step 5: Commit**

```bash
git add src/model.ts src/adapters/lsp.ts src/adapters/crush.ts src/adapters/copilot.ts test/lsp.test.ts
git commit -m "feat: add LSP adapter for OpenCode, Crush, Copilot CLI and Kiro"
```

### Task 2: Claude Code plugin LSP servers

**Files:**

- Create: `src/adapters/lsp-claude.ts`
- Modify: `src/adapters/lsp.ts` (call it from `lspAdapter.scan`)
- Test: `test/lsp.test.ts`

**Interfaces:**

- Consumes: `LspFile`, `readLspFile`, `addLspServers` from Task 1.
- Produces:
  - `export function enabledClaudePlugins(settings: { scope: Evidence['scope']; object: Record<string, unknown> }[]): Map<string, Evidence['scope']>` – input ordered lowest to highest precedence (`~/.claude/settings.json` user, `.claude/settings.json` project, `.claude/settings.local.json` project); the last file whose `enabledPlugins` has the key with a boolean value decides; returns keys resolved to `true` with that file's scope.
  - `export async function claudeLspFiles(context: ScanContext, sink: Sink): Promise<LspFile[]>` – reads the three settings files silently (they are shared), reads `<pluginsRoot>/installed_plugins.json` (LSP-only: evidence + generic findings; missing file gives nothing), and returns, for each enabled key, one `.lsp.json` file and one `.claude-plugin/plugin.json` file per accepted install record, with `toolId: 'claude-code'`, `toolName: 'Claude Code'`, `shared: false`, `scope` from `enabledClaudePlugins`.

Rules:

- `pluginsRoot` = `~/.claude/plugins`; cache root = absolute `CLAUDE_CODE_PLUGIN_CACHE_DIR` if set, else `<pluginsRoot>/cache`.
- Index shape (verified, `version: 2`): `{ plugins: { "<plugin>@<marketplace>": [{ scope: 'user'|'project', installPath, projectPath?, version, ... }] } }`.
- Accept a record when `scope === 'user'`, or `scope === 'project'` and `projectPath === context.cwd`. Accept `installPath` only when `isAbsolute(installPath)` and `relative(cacheRoot, normalize(installPath))` neither starts with `..` nor is absolute nor is empty.
- `.lsp.json` servers: the whole object. `plugin.json` servers: `lspServers` if a plain object; if an array, its plain-object elements merged; a string is ignored.
- A missing `.lsp.json` or `plugin.json` in the install dir is silent (most plugins have neither LSP file).

- [ ] **Step 1: Write the failing tests:**
  - `enabledClaudePlugins applies settings precedence`: user `{a@m: true, b@m: true}`, project `{b@m: false, c@m: true}`, local `{}` gives `Map{a@m→user, c@m→project}`.
  - `Claude plugin LSP servers come from the active install`: index with `pyright-lsp@official` user record `installPath: <home>/.claude/plugins/cache/official/pyright-lsp/1.0.0`; that dir has `.claude-plugin/plugin.json` with `lspServers: { pyright: { command: 'pyright-langserver' } }`; a stale sibling `0.9.0/.lsp.json` with `{ old: {} }`; user settings enables the plugin. Assert one `claude-code` component `lsp`/`pyright`/`user`; no `old`.
  - `Claude plugin disabled in project settings yields nothing`: same install, project settings `{ "pyright-lsp@official": false }`. Assert no `lsp` components.
  - `Claude plugin installPath outside the cache is ignored`: record `installPath: <home>/.claude/plugins/cache/../../evil` with a `.lsp.json` there. Assert no components.
  - `Claude project-scoped install for another project is ignored`: `scope: 'project', projectPath: '/other'`. Assert no components.
  - `malformed installed_plugins.json gives one malformed-config finding`.

- [ ] **Step 2: Run to verify failure**

Run: `npm run build && node --test dist/test/lsp.test.js`
Expected: build FAILS (cannot find `../src/adapters/lsp-claude.js`).

- [ ] **Step 3: Implement** the Produces items; `lspAdapter.scan` appends `await claudeLspFiles(context, claudeSink)` files to its table.

- [ ] **Step 4: Run all tests**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/adapters/lsp-claude.ts src/adapters/lsp.ts test/lsp.test.ts
git commit -m "feat: report LSP servers from enabled Claude Code plugins"
```

### Task 3: `--lsp` flag, terminal rendering, and default-run invariance

**Files:**

- Modify: `src/cli.ts:46` (`usage`), `:57` (`Options.lsp`), `:64` (`toggles['--lsp'] = { lsp: true }`), `:77` (default `lsp: false`), and the `scan()` call site (pass `options.lsp ? [...adapters, lspAdapter] : adapters`)
- Modify: `src/render/terminal.ts:39-68` (`entry()`)
- Test: `test/cli.test.ts`, `test/render.test.ts`

**Interfaces:**

- Consumes: `lspAdapter` from Task 1.
- Produces: terminal lines `  LSP <scope>: <names>` after the MCP lines, one per scope (order user, project, system), names sorted and de-duplicated, wrapped with the existing `list()`. Reuse the MCP grouping by parametrizing it on kind and label rather than copying it.

- [ ] **Step 1: Write the failing tests:**
  - `cli.test.ts` `--lsp is accepted and listed in usage`: `run(['--help'])` stdout includes `[--lsp]`; `run(['--lsp'], fake io)` returns `0`.
  - `cli.test.ts` `default run has no LSP data, --lsp adds it`: temp fixture (real `createReadonlyFs`) with `~/.config/opencode/opencode.json` `lsp: { gopls: { command: ['gopls'], env: { TOKEN: 'sk-secret' } } }` and `<cwd>/.kiro/settings/lsp.json` `languages: { typescript: {} }`. `--format json` without `--lsp`: no component with `kind === 'lsp'`, no evidence path ending `lsp.json`, no `lsp-servers` capability. With `--lsp`: the `opencode` tool has `lsp`/`gopls`. For each of `--format json`, `md`, `html` with `--lsp`: output does not contain `sk-secret` or `TOKEN`.
  - `render.test.ts` `terminal shows LSP lines per scope`: a tool with `lsp` components `gopls` (user), `pyright` (project), `gopls` (user, second file) renders `  LSP user: gopls` and `  LSP project: pyright`.
  - `cli.test.ts` `--lsp --skills keeps the skills view`: same fixture; output contains `\nSkills\n` and no `LSP `.

- [ ] **Step 2: Run to verify failure**

Run: `npm run build && node --test dist/test/cli.test.js dist/test/render.test.js`
Expected: FAIL (`--lsp` is a usage error with exit `2`; no `LSP` line).

- [ ] **Step 3: Implement** the flag, conditional adapter list, and terminal lines. Markdown and HTML need no change (they render `c.kind` generically); the tests confirm it.

- [ ] **Step 4: Run all tests**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Smoke-run the CLI**

Run: `npm run build && node bin/agent-inventory.mjs --lsp`
Expected: exit 0; any `LSP` lines show names only.

- [ ] **Step 6: Commit**

```bash
git add src/cli.ts src/render/terminal.ts test/cli.test.ts test/render.test.ts
git commit -m "feat: add opt-in --lsp flag for agent LSP server inventory"
```

### Task 4: Docs

**Files:**

- Modify: `README.md` (options table row for `--lsp`; short "LSP servers" section: supported agents OpenCode, Crush, GitHub Copilot CLI, Kiro CLI, Claude Code plugins; entries are configured servers, not installed or running ones; names only)
- Modify: `docs/ROADMAP.md` (rewrite the language-server Planned item to the machine-level half only; add a Done entry for agent LSP config; add a "Not covered" bullet with the spec's gap list: OpenCode/Crush/Grok built-in and auto-downloaded servers, `crushrc` LSP config, Grok CLI (`~/.grok/user-settings.json` `lsp`, adapter target unclear), Copilot root `lsp.json` and plugin LSP files, Claude `lspServers` string-path form and project-level plugin settings beyond the three settings files, Kiro IDE)

- [ ] **Step 1: Edit both files** as listed.
- [ ] **Step 2: Verify**

Run: `npm test && grep -n -- '--lsp' README.md`
Expected: tests pass; README shows the option row.

- [ ] **Step 3: Commit**

```bash
git add README.md docs/ROADMAP.md docs/superpowers/specs/2026-12-19-lsp-inventory-design.md docs/superpowers/plans/2026-12-19-lsp-inventory.md
git commit -m "docs: document --lsp and LSP coverage gaps"
```
