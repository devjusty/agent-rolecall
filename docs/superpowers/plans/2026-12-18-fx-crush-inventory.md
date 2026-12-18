# fx and Crush Inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inventory Vercel Labs fx and Charmbracelet Crush as distinct coding agents, with verified package attribution and safe configuration footprints.

**Architecture:** Extend the curated catalog and register two focused adapters through the existing `agentAdapter` factory. Add Crush's static JSON hook event detection to the shared parser, leaving executable Bash config presence-only. Reuse the current filesystem bounds, report sanitization, source probes, merging and renderers.

**Tech Stack:** Node.js >=22, TypeScript ESM, node:test, existing jsonc-parser and smol-toml.

**Spec:** `docs/superpowers/specs/2026-12-18-fx-crush-inventory-design.md`

## Global Constraints

- Offline, read-only, bounded local scan of home and current working directory; never execute agents, hooks, plugins, shell configuration or network calls.
- Separate `fx` and `crush` identities, agent category, executable detection on PATH.
- Crush Homebrew formula `crush`, npm/pnpm `@charmland/crush`; no `libfx` CLI mapping or unverified fx package mappings.
- No configuration values, credential material, sessions or arbitrary commands in reports; retain terminal, JSON, Markdown and HTML safety.
- Use current scan status distinction: executable/package = installed; configuration/skills only = footprint.

## Review Focus

- A project `.fx.json` containing secrets must identify a config without including values in any report format (Task 1).
- `FX_HOME` must override the default profile path without reading the old profile (Task 1).
- `libfx` in npm/pnpm metadata must not become an `fx` CLI installation (Task 1).
- Crush's `crushrc` and plugin files must be identified without reading or executing their bodies (Task 2).
- A malformed Crush JSON file must warn while leaving binary/package and other configuration evidence intact (Task 2).

---

### Task 1: fx identity and adapter

**Files:**

- Modify: `src/catalog.ts`
- Create: `src/adapters/fx.ts`
- Modify: `src/cli.ts`
- Modify: `test/sources.test.ts`
- Modify: `test/cli.test.ts`
- Modify: `test/adapters.test.ts`

**Interfaces:**

- Consumes: `agentAdapter(id: string, name: string, locations: (context: ScanContext) => Locations): Adapter`; `classify(source: string, packageName: string): CatalogEntry | undefined`; `run(argv: string[], io: CliIo): Promise<number>`.
- Produces: `adapter: Adapter` in `src/adapters/fx.ts`; catalog identity `fx`, category `agent`, no packages, executable `fx`.

- [ ] **Step 1: Write failing tests.** In `test/sources.test.ts`, assert `classify('npm', 'libfx') === undefined` and catalog `fx` has no package mappings. In `test/adapters.test.ts`, create a fixture with `FX_HOME` pointing to a custom profile, `settings.json`, `mcp.json`, user/project `.fx/skills/<name>/SKILL.md`, `.agents/skills/<name>/SKILL.md`, user `AGENTS.md`, project `.fx.json` containing a seeded secret, and `.mcp.json`; assert the CLI report contains `fx` as a footprint with user/project evidence and skills, but no seeded secret and no obsolete default-profile evidence. In `test/cli.test.ts`, assert `run(['--format','json'], io)` includes `fx` for a synthetic `fx` executable on PATH (or a project `.fx.json`) and keeps distinct identity from other agents. Use existing fixture patterns and real filesystem where possible.
- [ ] **Step 2: Run `npm test`.** Expected: tests fail because `fx` is not in the catalog or CLI scan.
- [ ] **Step 3: Implement.** Add catalog entry, `src/adapters/fx.ts` exporting `adapter` using `agentAdapter`; select valid absolute `FX_HOME` else `join(context.home, '.fx')`, locate documented JSON and plain instruction paths plus skill directories, and register in `src/cli.ts`. Read no sessions or auth files.
- [ ] **Step 4: Run `npm test` and `npm pack --dry-run`.** Expected: suite green; package contains `dist/src/adapters/fx.js`.
- [ ] **Step 5: Commit only Task 1 files** with `feat: inventory fx agent`.

### Task 2: Crush identity and adapter

**Files:**

- Modify: `src/catalog.ts`
- Create: `src/adapters/crush.ts`
- Modify: `src/adapters/shared.ts`
- Modify: `src/cli.ts`
- Modify: `test/sources.test.ts`
- Modify: `test/adapters.test.ts`

**Interfaces:**

- Consumes: `agentAdapter(id: string, name: string, locations: (context: ScanContext) => Locations): Adapter`; existing `Locations` fields `config`, `plain`, `skills`, `plugins`, `executable`; `classify(...)` and CLI `run(...)`.
- Produces: `adapter: Adapter` in `src/adapters/crush.ts`; catalog identity `crush`, category `agent`, Homebrew formula `crush`, npm/pnpm `@charmland/crush`, executable `crush`; hook event components from parsed static `crush.json`.

- [ ] **Step 1: Write failing tests.** In `test/sources.test.ts`, assert the three exact Crush mappings and negative unrelated/`libfx` mapping, plus source merge for Crush's package install. In `test/adapters.test.ts`, fixture with XDG user `crushrc`, cwd `.crushrc`, user/project `crush.json` with `hooks.PreToolUse` commands containing a seeded secret, user/project plugins with scripts containing another secret, user/project skills with manifests, and binary on PATH; assert one `crush` tool, installed status, scoped config/skill/plugin/hook components, and no command/script text in serialized report. Separately assert malformed project JSON yields `malformed-config` but retains the tool and other evidence.
- [ ] **Step 2: Run `npm test`.** Expected: tests fail because the Crush adapter/mappings/hook detection are absent.
- [ ] **Step 3: Implement.** Add the catalog entry and `src/adapters/crush.ts` via `agentAdapter`, include documented XDG/default user configuration/skill/plugin directories and cwd `.crush` plus top-level config variants. Register in `src/cli.ts`. In `src/adapters/shared.ts`, recognize Crush static JSON `hooks` object keys as unverified hook event names; do not parse or execute Bash `crushrc`, read plugin bodies, expand arbitrary configured paths, or emit hook commands.
- [ ] **Step 4: Run `npm test`, `npm pack --dry-run`, and `node bin/agent-inventory.mjs --help`.** Expected: suite green, package includes both adapters, CLI help succeeds.
- [ ] **Step 5: Commit only Task 2 files** with `feat: inventory Crush agent`.

## Final verification

- Run `npm test`, `npm pack --dry-run`, and `git status --short`; expect all tests green, adapters packaged, and no uncommitted product files.
- Review the diff against the spec for read-only operation, attribution, scope and leakage; record any limitations explicitly.
