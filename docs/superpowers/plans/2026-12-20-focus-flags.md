# Focus Flags and Expanded Help Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Seven combinable focus flags that narrow the report in every format, findings tagged with the component kinds they concern, and an expanded `--help`.

**Architecture:** Findings get an optional `kinds` list set where they are created. A pure `focusReport(report, view)` in `src/view.ts` trims the sanitized report after the scan; the CLI computes the exit code from the untrimmed report. A shared `visibleSections(report)` helper tells the terminal, Markdown and HTML renderers which sections to print.

**Tech Stack:** TypeScript (ESM, Node >=22), `node:test`, Biome (`npx biome check .` runs in CI).

**Spec:** `docs/superpowers/specs/2026-12-20-focus-flags-design.md`

## Global Constraints

- No focus flag: report and every format's output unchanged, except `--help` text. `view` is absent from the report.
- `schemaVersion` stays `1`; `Report.view?: string[]` and `Finding.kinds?: Component['kind'][]` are additive.
- Exit codes unchanged (`2` usage, `1` incomplete scan or unwritable `--output`, `0` otherwise); computed from the untrimmed report.
- Focus flags: tool `--agents`, `--developer-tools`; component `--skills`→`skill`, `--plugins`→`plugin`, `--hooks`→`hook`, `--mcp`→`mcp`, `--lsp`→`lsp`. `--lsp` still adds `lspAdapter` to the scan.
- `view` value: sorted flag names without dashes, e.g. `["agents", "skills"]`.
- `npm test` and `npx biome check .` (tracked files) pass before each commit; fallow gate must not fail.

## Review Focus

1. A tool whose only MCP evidence is a malformed config stays visible under `--mcp` with its warning. Test in Task 2.
2. `--agents --format md` must not print a "Developer tools" table claiming none exist. Test in Task 3.
3. All adapters failing plus a focus flag still exits `1`. Test in Task 4.
4. Repeating a flag (`--skills --skills`) is accepted and gives `view: ["skills"]`. Test in Task 4.
5. A new finding code added without a decision fails the guard test. Test in Task 1.

---

### Task 1: Tag findings with component kinds

**Files:**

- Modify: `src/model.ts` (`Finding.kinds?: Component['kind'][]`)
- Modify: `src/adapters/shared.ts:47-55` (`scanConfig` findings) and `:93-100` (`unreadable-directory`)
- Modify: `src/adapters/lsp.ts:43-62`, `src/adapters/lsp-claude.ts:39-47`, `src/adapters/vscode.ts:40,54,70,83`, `src/adapters/skills.ts:79`, `src/audit.ts:32`
- Test: `test/findings.test.ts` (new)

**Interfaces:**

- Produces: `Finding.kinds`. Values:
  - `scanConfig` config findings: `['mcp', 'lsp', 'plugin', 'hook']`
  - `readLspFile`, `readIndex` config findings: `['lsp']`
  - VS Code config findings and profiles `unreadable-directory`: `['mcp']`
  - `shared.ts` `unreadable-directory`: `[kind]` for `skill`/`plugin`/`hook`; no `kinds` when `kind === 'config'`
  - `skill-link-outside-roots`: `['skill']`; `missing-reference`: `[component.kind]`
  - All other codes: no `kinds`

- [ ] **Step 1: Write failing tests** in `test/findings.test.ts`:
  - `config findings carry the component kinds a config can declare`: fixture (pattern from `test/lsp.test.ts`) with malformed `~/.config/opencode/opencode.json`; `opencodeAdapter.scan` finding `malformed-config` has `kinds` `['mcp','lsp','plugin','hook']`.
  - `LSP-only config findings are tagged lsp`: malformed `.kiro/settings/lsp.json` via `lspAdapter` gives `kinds: ['lsp']`.
  - `skill findings are tagged skill`: a skill link pointing outside roots gives `skill-link-outside-roots` with `kinds: ['skill']`; a missing hook/skill reference from `audit()` gives `kinds: [kind]`.
  - `every emitted finding code is tagged or declared tool-level`: read all `src/**/*.ts` text, collect codes matching `/code: '([a-z-]+)'/g` and `/finding\('([a-z-]+)'/g`; assert each is in `TAGGED = ['unreadable-config','malformed-config','empty-config','unreadable-directory','missing-reference','skill-link-outside-roots']` or `TOOL_LEVEL = ['ambiguous-executable','malformed-package-metadata','package-source-unreadable','package-source-unavailable','adapter-error','scan-incomplete']`, and that the union equals the collected set (a removed code also fails).

- [ ] **Step 2: Run to verify failure**

Run: `npm run build && node --test dist/test/findings.test.js`
Expected: FAIL (`kinds` undefined).

- [ ] **Step 3: Implement** the tagging above. `scanConfig`/`readLspFile`/`readIndex` add `kinds` inside their local `finding` helpers.

- [ ] **Step 4: Run all tests and Biome**

Run: `npm test && npx biome check src test`
Expected: all pass (existing finding assertions use `deepEqual` on code/path tuples, not whole objects; fix any that compare whole finding objects by adding the expected `kinds`).

- [ ] **Step 5: Commit**

```bash
git add src test
git commit -m "feat: tag findings with the component kinds they concern"
```

### Task 2: `focusReport` view trimming

**Files:**

- Modify: `src/model.ts` (`Report.view?: string[]`)
- Create: `src/view.ts`
- Test: `test/view.test.ts`

**Interfaces:**

- Consumes: `Finding.kinds` (Task 1), `compare(tools, findings)` from `src/audit.ts`.
- Produces:
  - `export type FocusFlag = 'agents' | 'developer-tools' | 'skills' | 'plugins' | 'hooks' | 'mcp' | 'lsp'`
  - `export const focusFlags: readonly FocusFlag[]` in flag-table order (agents, developer-tools, skills, plugins, hooks, mcp, lsp)
  - `export const componentKindOf: Partial<Record<FocusFlag, Component['kind']>>` (skills→skill, plugins→plugin, hooks→hook, mcp→mcp, lsp→lsp)
  - `export function focusReport(report: Report, view: ReadonlySet<FocusFlag>): Report`

Rules (spec "Trimming rules"): empty view returns `report` as-is. Tool flags filter by category (union). Component flags keep only matching components (union); a tool survives if it has a matching component or a kept finding. Findings: no `toolId` always kept; otherwise tool must pass the tool filter and, when component flags are set, `kinds` must intersect them. Comparison recomputed with `compare()`. `view` = sorted flag names. Input report is not mutated.

- [ ] **Step 1: Write failing tests** in `test/view.test.ts` with a hand-built report (agent `claude-code` with skill+mcp+plugin components; agent `crush` with no components and a `malformed-config` finding tagged `['mcp','lsp','plugin','hook']`; developer tool `herdr` with an untagged `ambiguous-executable` finding; a scan-wide `adapter-error`):
  - `empty view returns the report unchanged`: `assert.equal(focusReport(r, new Set()), r)`; no `view` key.
  - `--agents keeps agents with all components`: tools `['claude-code','crush']`, claude-code keeps 3 components, `view: ['agents']`, findings include crush's and the scan-wide one, not herdr's.
  - `--mcp keeps tools with mcp components or mcp-tagged findings`: tools `['claude-code','crush']`; claude-code components only `mcp`; crush kept with zero components; herdr's untagged finding dropped; scan-wide kept.
  - `--agents --skills narrows both ways`: tools `['claude-code']` with only the skill component.
  - `--skills --mcp unions component kinds`: claude-code keeps skill+mcp components.
  - `--agents --developer-tools keeps every tool`: tool ids equal the full report's; `view: ['agents','developer-tools']`.
  - `comparison is recomputed`: under `--developer-tools`, `comparison.tools.map(t => t.id)` equals `['herdr']`.
  - `input is not mutated`: deep-equal to a `structuredClone` taken before.

- [ ] **Step 2: Run to verify failure**

Run: `npm run build && node --test dist/test/view.test.js`
Expected: build FAILS (cannot find `../src/view.js`).

- [ ] **Step 3: Implement** `src/view.ts` per Interfaces.

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/model.ts src/view.ts test/view.test.ts
git commit -m "feat: add focusReport to trim reports to a focus view"
```

### Task 3: View-aware renderers

**Files:**

- Modify: `src/render/shared.ts` (add `visibleSections`)
- Modify: `src/render/terminal.ts` (signature, component sections, `View:` line, `Summary:` always)
- Modify: `src/render/markdown.ts`, `src/render/html.ts`
- Modify tests calling `renderTerminal(report, x, true)` / `(report, x, false, width)`: `test/adapters.test.ts:1281,1320`, `test/render.test.ts:196,201,236`, `test/cli.test.ts:208`
- Test: `test/render.test.ts`

**Interfaces:**

- Consumes: `focusFlags`, `componentKindOf`, `FocusFlag` (Task 2); `Report.view`.
- Produces:
  - `export function visibleSections(report: Report): { agents: boolean; developerTools: boolean; components: Component['kind'][] }` in `src/render/shared.ts`. No view: `{ agents: true, developerTools: true, components: [] }`. With a component flag: both tool flags `false`, `components` = active kinds in flag order. Tool flags only: `agents`/`developerTools` true only for the flags given.
  - `export function renderTerminal(report: Report, expanded = false, width?: number): string` (the `skills` parameter is removed; callers set `report.view` instead).
- Terminal: `View: <flags joined by ', '>` after `Scope:` when `view` set. Tool sections per `visibleSections`. Component sections, in order, titled `Skills`, `Plugins`, `Hooks`, `MCP servers`, `LSP servers`: `Skills` is today's `skillSection` unchanged; the others list `- <tool name>` then `  <scope>[ (<profile>)]: <sorted unique names>` per scope (reuse `scopedLines`/`list`), `- None detected` when empty. `Findings:` and `Summary:` always printed.
- Markdown/HTML: `View: …` line after `Scope:`; omit `Agents`/`Developer tools` tables when not visible; when `components` is non-empty also omit the `Comparison` table.

- [ ] **Step 1: Update existing call sites** to the new signature (`renderTerminal({ ...report, view: ['skills'] }, false)` where `skills` was `true`; drop the third argument where it was `false` and a width follows). Adjust `test/render.test.ts:201`'s "no Skills section by default" as-is, and any `--skills` test asserting `Summary:` is absent to assert it is present.

- [ ] **Step 2: Write failing tests** in `test/render.test.ts`:
  - `visibleSections follows the view`: cases no view, `['agents']`, `['agents','mcp']`, `['mcp','skills']` (components `['skill','mcp']`).
  - `terminal component views list each kind by tool and scope`: report with `view: ['hooks','mcp']`, a tool with hooks (user) and mcp (project) renders `View: hooks, mcp`, `\nHooks\n- Agent\n  user: …`, `\nMCP servers\n`, no `Agents (` line, and a `Summary:` line.
  - `terminal --agents omits the developer tools section`: `view: ['agents']` has `Agents (` and no `Developer tools (`.
  - `Markdown and HTML omit filtered sections`: `view: ['agents']` has no `Developer tools`; `view: ['mcp']` has `## Components` and `## Findings`, no `## Agents`, `## Comparison`; both show `View: agents` / `View: mcp`. No view: output identical to a snapshot rendered before this task (capture `renderMarkdown(report)`/`renderHtml(report)` from the existing fixture and compare against strings containing all five section headers).

- [ ] **Step 3: Run to verify failure**

Run: `npm run build && node --test dist/test/render.test.js`
Expected: FAIL (`visibleSections` missing).

- [ ] **Step 4: Implement** `visibleSections` and the renderer changes.

- [ ] **Step 5: Run all tests and Biome**

Run: `npm test && npx biome check src test`
Expected: pass. (CLI still passes `options.skills` until Task 4: temporarily map it to `report.view` in `render()` so the suite stays green.)

- [ ] **Step 6: Commit**

```bash
git add src/render test
git commit -m "feat: render focus views in terminal, Markdown and HTML"
```

### Task 4: CLI focus flags, expanded help, docs

**Files:**

- Modify: `src/cli.ts` (`usage`, help text, `Options`, toggles, `run`, `render`)
- Modify: `README.md`, `docs/agents.md`, `docs/ROADMAP.md`
- Test: `test/cli.test.ts`

**Interfaces:**

- Consumes: `focusReport`, `focusFlags`, `FocusFlag` (Task 2); `renderTerminal(report, expanded, width)` (Task 3).
- Produces:
  - `Options = { format; output?; expanded: boolean; view: Set<FocusFlag> }`; each `--<flag>` toggle adds to `view`.
  - `run()`: scan with `options.view.has('lsp') ? [...adapters, lsp] : adapters`; `code` from the full report (`scan-incomplete` → `1`); render `focusReport(report, options.view)`.
  - `usage` (short, used with usage errors): `Usage: agent-inventory [--format terminal|json|md|html] [--output PATH] [--audit] [--agents] [--developer-tools] [--skills] [--plugins] [--hooks] [--mcp] [--lsp] [--help] [--version]`.
  - `help`: the spec's "Expanded help text" content; printed by `--help`, `-help`, `-H`.

- [ ] **Step 1: Write failing tests** in `test/cli.test.ts`:
  - `--help prints the expanded help`: contains `Exit codes:`, `Examples:`, and every flag in `focusFlags` as `--<flag>`; `-help` and `-H` identical (existing alias test keeps passing).
  - `usage errors still print the short usage`: `run(['--bogus'])` exits `2`; stderr starts with `Usage: agent-inventory [--format` and does not contain `Examples:`.
  - `every focus flag is accepted`: each `--<flag>` with the empty-fs `io()` returns `0`.
  - `--skills --format json writes a focused report to --output`: real-fs fixture with one Claude skill and a Claude MCP entry; `run(['--skills','--format','json','--output','out.json'])`; written JSON has `view: ['skills']` and only `skill` components.
  - `repeated flags are harmless`: `--skills --skills --format json` gives `view: ['skills']`.
  - `focus never hides an incomplete scan`: `io()` context whose `fs.stat`/`readText`/`list` throw and probe throws, so every adapter fails; `run(['--agents'])` returns `1`.
  - `no flags keep JSON without view`: `--format json` output has no `view` key.
  - Update the existing `--lsp --skills keeps the skills view` test: now both sections show (`\nSkills\n` and `\nLSP servers\n`), and `LSP user: gopls` style lines become `  user: gopls` under `LSP servers`.

- [ ] **Step 2: Run to verify failure**

Run: `npm run build && node --test dist/test/cli.test.js`
Expected: FAIL (unknown option `--agents`, short help).

- [ ] **Step 3: Implement** the CLI changes; remove the Task 3 temporary mapping.

- [ ] **Step 4: Update docs**
  - README options table regrouped into Output / Focus / Other with the spec's descriptions; focus rules and combination examples; behavior changes (`--skills` narrows every format and keeps `Summary:`; `--lsp` is an LSP-only view); `-help`/`-H` aliases; exit codes unchanged.
  - `docs/agents.md`: MCP and LSP sections refer to the `--mcp` / `--lsp` views and the `LSP servers` section.
  - `docs/ROADMAP.md`: remove the LSP-detail/`--verbose` item; in "Expand the CLI flag set" mark `--help`, section filters and component views done; keep `--tool`, `--list-tools`, scope flags, `--severity`, `--fail-on`, `--evidence`, `--compare` planned under the focus model; add a Done entry.

- [ ] **Step 5: Verify**

Run: `npm test && npx biome check . && node bin/agent-inventory.mjs --agents --skills && node bin/agent-inventory.mjs --mcp --format md | head -20 && node bin/agent-inventory.mjs -H`
Expected: tests pass; Biome clean for tracked files (untracked drafts may still be flagged); focused output shows `View:` and only the chosen sections; help shows all flags.

- [ ] **Step 6: Commit**

```bash
git add src test README.md docs/agents.md docs/ROADMAP.md docs/superpowers/specs/2026-12-20-focus-flags-design.md docs/superpowers/plans/2026-12-20-focus-flags.md
git commit -m "feat: add combinable focus flags and expanded help"
```
