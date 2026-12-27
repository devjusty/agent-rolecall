# Warp Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Detect Warp as one tool that is both a coding agent and a developer tool.

**Architecture:** An optional `alsoCategory` comes from the catalog and is stamped onto tools in `scan()`. The focus filter, summary and renderers use it to find Warp under both flags while listing it once. A normal `agentAdapter()` config finds Warp's files, with a small Warp-specific MCP key parser.

**Tech Stack:** TypeScript (ESM, Node >=22), `node:test`, Biome, fallow. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-27-warp-detection-design.md`

## Global Constraints

- Tool id `warp`, name `Warp`, `category: 'agent'`, `alsoCategory: 'developer-tool'`.
- `schemaVersion` stays 1. `alsoCategory` is omitted, not `undefined` or `null`, for every other tool.
- All file access goes through `ctx.fs`. Nothing discovered is executed.
- Bare `oz` is never looked up. `warp` is looked up only in its documented install folder.
- Do not retag any other tool, and do not look in `/Applications`.
- Tests run from `dist/`, so build first: `npm run build && node --test dist/test/<file>.test.js`.
- Work only in the worktree `../rolecall-warp`, on branch `feat/warp-detection`. The main checkout holds someone else's uncommitted Impeccable work: do not stage, stash, edit or build there. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. Running from the home folder: `~/.warp` is not also reported as project files, and servers are listed once. (Task 2)
2. Running from a repository subfolder: root MCP files, and skills and `WARP.md` at each level, are found; a `.warp/.mcp.json` in the subfolder is not. (Task 2)
3. A flat-map MCP file with non-server keys such as `$schema`: only real servers are listed. (Task 2)
4. A repository with only `AGENTS.md` or `.mcp.json`: no Warp entry. (Task 2)
5. `--agents --developer-tools` together: Warp is listed and counted once. (Task 1)

---

### Task 1: Second category, from catalog to report

**Files:**

- Modify: `src/model.ts` (`Tool`), `src/catalog.ts`, `src/scan.ts`, `src/view.ts`
- Modify: `src/render/shared.ts`, `src/render/terminal.ts`, `src/render/markdown.ts`, `src/render/html.ts`
- Test: `test/sources.test.ts`, `test/view.test.ts`, `test/render.test.ts`

**Interfaces:**

- Consumes: nothing new.
- Produces:
  - `Tool.alsoCategory?: Tool['category']` and `CatalogEntry.alsoCategory?: Tool['category']`
  - catalog entry `warp`
  - in `src/render/shared.ts`: `shownCategory(tool: Tool, report: Report): Tool['category']` and `alsoNote(tool: Tool, report: Report): string`

- [ ] **Step 1: Create the worktree**

From the main checkout:

```bash
git worktree add ../rolecall-warp -b feat/warp-detection main
cp docs/superpowers/specs/2026-12-27-warp-detection-design.md ../rolecall-warp/docs/superpowers/specs/
cp docs/superpowers/plans/2026-12-27-warp-detection.md ../rolecall-warp/docs/superpowers/plans/
cd ../rolecall-warp && pnpm install --frozen-lockfile && npm test
git add docs/superpowers && git commit -m "docs: add Warp detection design and plan"
```

Expected: the existing tests pass before any change.

- [ ] **Step 2: Write the failing source test** in `test/sources.test.ts`

`'Warp packages map to one agent that is also a developer tool'`:

```ts
for (const cask of ['warp', 'warp@preview', 'warp-agent-cli', 'oz', 'oz@preview']) {
  assert.equal(classify('homebrew-cask', cask)?.id, 'warp');
}
for (const name of ['warp-terminal', 'oz-stable', 'oz-preview']) {
  assert.equal(classify('dpkg', name)?.id, 'warp');
  assert.equal(classify('rpm', name)?.id, 'warp');
}
assert.equal(classify('npm', 'warp'), undefined);
assert.equal(classify('homebrew-cask', 'cloudflare-warp'), undefined);
```

Then scan with a Homebrew probe listing the cask `warp` and the formula `crush`, using this file's `context()` helper and the existing cask tests' JSON shape. Assert that the `warp` tool has `category === 'agent'`, `alsoCategory === 'developer-tool'` and `installed === true`, and that `'alsoCategory' in crushTool` is `false`.

- [ ] **Step 3: Write the failing view tests** in `test/view.test.ts`

Build a report from `sample()` plus `{ ...tool('warp', 'agent', [component('mcp', 'w')]), alsoCategory: 'developer-tool' }`, recomputing `comparison`.

- `'a tool with a second category passes both tool flags'`: ids for `view('agents')` are `['claude-code', 'crush', 'warp']`; for `view('developer-tools')`, `['herdr', 'warp']`; for both flags, all four with `warp` once; for `view('developer-tools', 'mcp')`, `['warp']`.
- `'a finding for an unlisted tool follows its second category'`: use `sample()` without a `warp` tool, plus a `malformed-config` finding with `toolIds: ['warp']`. The finding is kept under both `view('agents')` and `view('developer-tools')`.

- [ ] **Step 4: Write the failing render test** in `test/render.test.ts`

`'a tool with a second category is listed and counted once'`: a report holding only a config-only Warp tool (`installed: false`, `alsoCategory: 'developer-tool'`), rendered with three `view` values:

| `report.view`                   | Terminal                                                                                        | `summaryLine` starts with    |
| ------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------- |
| absent                          | matches `/Warp\s+config only \(also a developer tool\)/` and `/Developer tools: none detected/` | `1 agent, 0 developer tools` |
| `['developer-tools']`           | matches `/Warp\s+config only \(also an agent\)/`                                                | `0 agents, 1 developer tool` |
| `['agents', 'developer-tools']` | same as absent                                                                                  | `1 agent, 0 developer tools` |

For the absent view, also assert that Markdown contains `## Agents (1)` and `## Developer tools (0)`, that HTML contains `Agents (1)` and `Developer tools (0)`, that both contain `also a developer tool`, and that JSON keeps `alsoCategory`.

- [ ] **Step 5: Run the tests to verify they fail**

Run: `npm run build`
Expected: FAIL, type errors for the unknown property `alsoCategory`.

- [ ] **Step 6: Add the fields, the catalog entry and the stamp**

- Add `alsoCategory?` to `Tool` (after `basis?`) and to `CatalogEntry`.
- Add the `warp` catalog entry with the casks and the dpkg and rpm names from Step 2. Set `executables: ['warp-terminal', 'oz-preview']`. Comment why bare `oz` and `warp` are absent: the names are too generic.
- In `scan()`, where `basis` is set, look up the tool's catalog entry and set `tool.alsoCategory` only when the entry has one.

- [ ] **Step 7: Update the filter and the renderers**

- `focusReport()`: a tool passes when `category` or `alsoCategory` is selected. The unlisted-tool fallback applies the same rule to the catalog entry. Share one predicate between them.
- `shownCategory()`: returns `alsoCategory` when it is set, the view has that category's flag, and the view lacks the main category's flag. Otherwise returns `category`.
- `alsoNote()`: returns `''` without `alsoCategory`. Otherwise it names whichever category is not shown: `also a developer tool` or `also an agent`.
- Replace the `tool.category === ...` tests in `summaryLine` and the three renderers with `shownCategory()`. Keep the `generic` exclusions.
- Append ` (<note>)` to the terminal row's source text, before dimming, and to the Markdown and HTML Status cell. Escape it like the rest of the cell.

- [ ] **Step 8: Run the tests to verify they pass**

Run: `npm test`
Expected: PASS, with no change to existing tests.

- [ ] **Step 9: Commit**

```bash
git add src test
git commit -m "feat: support tools that are both agent and developer tool"
```

---

### Task 2: Warp adapter and MCP keys

**Files:**

- Create: `src/adapters/warp.ts`
- Modify: `src/adapters/config-parsers.ts`, `src/cli.ts` (import, and register after `kiro`)
- Test: `test/adapters.test.ts`

**Interfaces:**

- Consumes: the `warp` catalog entry (Task 1); `agentAdapter()` and `workspaceDirs()` from `src/adapters/shared.ts`.
- Produces: `warpAdapter`, built with `agentAdapter('warp', 'Warp', ...)`.

- [ ] **Step 1: Write the failing tests** in `test/adapters.test.ts`, using `fixture`, `toolOf` and `scan(ctx, [warp])`

1. `'Warp settings are found per platform and channel'`: for each path below, writing only that `settings.toml` (content `[general]\n`) gives `installed === false` and `footprint === true`.
   - `darwin`: `~/.warp`, `~/.warp-preview`
   - `linux`: `~/.config/warp-terminal`, `~/.config/warp-terminal-preview`, and `$XDG_CONFIG_HOME/warp-terminal` when that variable is absolute
   - `win32`: `%LOCALAPPDATA%\warp\Warp\config`, `%LOCALAPPDATA%\warp\WarpPreview\config`
2. `'Warp launchers count only under distinctive names or in the install folder'`: executables named `oz` and `warp` in a folder on `PATH` give no tool. `~/.local/bin/warp` as a symlink to a file in `~/.warp/tui`, off `PATH`, gives `installed === true`. `warp-terminal` on `PATH` gives `installed === true`.
3. `'Warp CLI install folder alone is a footprint'`: only `~/.warp/tui/` exists; `footprint === true` and `installed === false`.
4. `'Warp MCP files accept every documented layout'`: write each to `~/.warp/.mcp.json` in turn and expect exactly the MCP server names `['one']`:

```ts
const server = { command: 'secret-cmd' };
const layouts = [
  { mcpServers: { one: server } },
  { mcp_servers: { one: server } },
  { servers: { one: server } },
  { mcp: { servers: { one: server } } },
  { $schema: 'x', options: { debug: true }, one: server },
];
```

Also `{ one: { url: 'https://secret.invalid' } }` lists `one`, `{ mcpServers: {} }` lists nothing, and no report contains `secret`.
5. `'Warp settings never declare MCP servers'`: a `settings.toml` with `[tools]\ncommand = "x"\n` lists no `mcp` component.
6. `'Warp reads project files from the repository root down'`: put `.git/` in `ctx.cwd` and scan with `cwd` set to `<repo>/ui`. Create `.warp/.mcp.json` (server `root`), `.warp/skills/a/SKILL.md` and `WARP.md` at the root, and `.warp/.mcp.json` (server `nested`), `.warp/skills/b/SKILL.md` and `WARP.md` in `ui`. Expect the MCP server `root` only, skills `a` and `b`, two `WARP.md` config components, all with scope `project`.
7. `'Warp in the home folder is not also a project'`: `cwd = home`, with `~/.warp/.mcp.json` (server `one`) and `~/.warp/skills/a/SKILL.md`. Expect one `mcp` and one `skill` component, both with scope `user`.
8. `'Shared files alone never show Warp'`: a project with `AGENTS.md`, `.mcp.json` (server `shared`) and `.agents/.mcp.json` (server `agents`), plus `~/.agents/AGENTS.md`, gives no tool. After adding `~/.warp/.mcp.json` with `{"mcpServers":{}}`, both servers and both `AGENTS.md` files are listed.
9. `'Other agents\' MCP configuration is not credited to Warp'`: with `~/.warp/.mcp.json` as in test 8, servers in `~/.claude.json`, `~/.codex/config.toml` and `~/.agents/.mcp.json` are not listed.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run build`
Expected: FAIL, cannot find module `../src/adapters/warp.js`.

- [ ] **Step 3: Implement `src/adapters/warp.ts`**

`levels` is `workspaceDirs(context)` without the home folder. `root` is its last entry and may be undefined, in which case there are no project files. Return:

- `executable: ['warp-terminal', 'oz-preview']`
- `executableDirs`: `~/.local/bin`, or `%LOCALAPPDATA%\Warp\bin` on Windows, with names `['warp']`
- `data`: `~/.warp/tui`, or `%LOCALAPPDATA%\Warp\tui` on Windows
- `config`: the platform's two `settings.toml` files, `~/.warp/.mcp.json`, and `<root>/.warp/.mcp.json`
- `skills`: `~/.warp/skills`, and `.warp/skills` at each level
- `plain`: `WARP.md` at each level
- `shared.config`: `<root>/.mcp.json` and `<root>/.agents/.mcp.json`
- `shared.plain`: `~/.agents/AGENTS.md` (scope `user`), and `AGENTS.md` at each level

Use `XDG_CONFIG_HOME` only when it is absolute. Without `LOCALAPPDATA`, leave out the Windows paths.

- [ ] **Step 4: Teach `mcpServersFor` Warp's layouts** in `src/adapters/config-parsers.ts`

Pass `path` to `mcpServersFor` and add `warpServers(path: string, object: Json): Json | undefined`:

- a file not named `.mcp.json` returns `undefined`
- a `.mcp.json` whose parent folder is not `.warp` returns only `mcpServers`
- otherwise return the first present of `mcpServers`, `mcp_servers`, `servers`, `mcp.servers`; with none present, return the top-level entries that are objects with a string `command` or `url`

- [ ] **Step 5: Register `warp`** in `src/cli.ts`: the import, and the `adapters` array after `kiro`.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src test
git commit -m "feat: detect Warp, its agent CLI, MCP servers, skills and rules"
```

---

### Task 3: Documentation and final checks

**Files:**

- Modify: `README.md`, `CHANGELOG.md`, `AGENTS.md`, `docs/agents.md`, `docs/developer-tools.md`, `docs/mcp.md`, `docs/skills.md`, `docs/lsp.md`, `docs/development/ROADMAP.md`

**Interfaces:**

- Consumes: the behavior of Tasks 1 and 2.
- Produces: nothing used by code.

- [ ] **Step 1: Update the user docs**

- `README.md`: add Warp to the coding agents list, noting that it is also a developer tool. Say that `--agents` and `--developer-tools` both include it, and that JSON has an optional `alsoCategory`.
- `docs/agents.md`: add a catalog row with the launchers and packages. Add a note covering the paths, the shared files, why bare `oz` and `warp` on `PATH` do not count, and that an app outside a package manager shows as a footprint.
- `docs/developer-tools.md`: add one line pointing to the Warp note in `docs/agents.md`.
- `docs/mcp.md`: add a row with `~/.warp/.mcp.json`, the repository root `.warp/.mcp.json`, the shared `.mcp.json` and `.agents/.mcp.json`, and the five layouts. State that other agents' configuration is not credited to Warp.
- `docs/skills.md`: add a row with `~/.warp/skills` and `.warp/skills` at each level up to the repository root.
- `docs/lsp.md`: add Warp to the agents without LSP configuration.

- [ ] **Step 2: Update the project docs**

- `CHANGELOG.md`, under `Unreleased` / `Added`: one entry for Warp detection and one for `alsoCategory`, stating that `schemaVersion` does not change.
- `docs/development/ROADMAP.md`: remove the Warp row from the skills CLI backlog, add a done item, and add these to "Not covered": an `oz` launcher from a direct download or the app, the Linux Preview package, and MCP servers configured only in the app.
- `AGENTS.md`, Architecture: one bullet saying that `alsoCategory` is set in `catalog.ts`, stamped by `scan()`, and placed by `shownCategory()`.

- [ ] **Step 3: Run every check**

Run: `npm test && npm run check && git diff --check`
Expected: all pass. Use `npm run check:fix` for formatting.

Run: `fallow audit --format json --quiet --explain --gate-marker agent`
Expected: the verdict is not `fail`. Fix any finding this branch introduced.

- [ ] **Step 4: Check against this Mac**

Run: `node bin/agent-rolecall.mjs --developer-tools` and `node bin/agent-rolecall.mjs --agents`
Expected: both list Warp as `config only`, noted `also an agent` and `also a developer tool` respectively. This Mac has `~/.warp/settings.toml` and no Homebrew package for Warp.

- [ ] **Step 5: Note the overlap with Impeccable**

That work touches `catalog.ts`, `cli.ts`, `adapters/shared.ts`, `test/adapters.test.ts`, `test/sources.test.ts` and several docs. If it has reached `main`, merge `main` into this branch and rerun Step 3. If not, say in the final report that conflicts are likely.

- [ ] **Step 6: Commit**

```bash
git add README.md CHANGELOG.md AGENTS.md docs
git commit -m "docs: document Warp detection"
```
