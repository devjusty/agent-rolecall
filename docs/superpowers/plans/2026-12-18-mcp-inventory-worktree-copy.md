# MCP Inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Report configured MCP server names for documented agent configurations and VS Code user profiles, without launching servers or exposing configuration values.

**Architecture:** Add `mcp` components to the existing report model and extract only server-name keys through client-specific parsers. Add a configuration-only VS Code adapter for default, saved-profile, and current-project files; reuse the common renderers and findings model.

**Tech Stack:** TypeScript ESM, Node.js >=22, `node:test`, existing `jsonc-parser` and `smol-toml`; add `yaml` only for Goose's documented YAML configuration.

**Spec:** `docs/superpowers/specs/2026-12-18-mcp-inventory-design.md`

## Global Constraints

- “Do not start MCP servers, invoke configured commands, contact remote servers, or verify packages or server health.”
- “Do not scan projects other than the current working directory.”
- “Preserve the existing `ReadonlyFs` boundary: never follow symlinks or open symlink targets.”
- “Keep file reads bounded by existing `MAX_FILE_BYTES` and directory listings bounded by existing `MAX_ENTRIES`.”
- “Keep `schemaVersion: 1`; add MCP components and an optional profile label without changing existing report structure.”
- “Continue sanitizing all report strings through `sanitizeReport`.”
- “Parse only client-specific, documented configuration keys. Reuse existing generic malformed/unreadable-config findings.”
- “Extract only server-name keys. Never copy commands, arguments, URLs, headers, environment values, or parser errors into report components or findings.”

## Review Focus

- Config values can contain credentials or commands; tests must prove report output contains only server names.
- Identical names can occur in user, project, and VS Code profile configs; tests must prove declarations remain separate.
- Malformed, unreadable, oversized, or symlinked configs must preserve current bounded-read and generic-finding behavior.
- VS Code profile directories can exceed the filesystem listing bound; tests must prove scanning respects `ReadonlyFs.list` and profile labels.
- A client can have a config footprint without declared servers; tests must prove `mcp-servers` appears only when extraction succeeds.

---

### Task 1: Agent MCP configuration extraction

**Files:**

- Modify: `src/model.ts`
- Modify: `src/adapters/shared.ts`
- Modify: `src/adapters/config-parsers.ts`
- Modify: `src/adapters/goose.ts`
- Modify: documented client adapters in `src/adapters/`
- Modify: `package.json` and `pnpm-lock.yaml` for Goose YAML parsing
- Test: `test/adapters.test.ts`

**Interfaces:**

- Consumes: `Evidence`, `Sink`, `ScanContext`, and existing adapter config locations.
- Produces: `Component.kind` includes `'mcp'`; `Component.profile?: string`; `parseConfigObject(path: string, text: string): Record<string, unknown>` parses bounded JSONC, TOML, or YAML config text; `addMcpServers(sink: Sink, source: Evidence, servers: Record<string, unknown>, profile?: string): void`; `parseConfig(id: string, path: string, object: Json, source: Evidence, sink: Sink, cwd: string): void` receives current `cwd` for project-keyed client settings.

- [ ] **Step 1: Verify current official config docs, then write failing adapter tests** for Claude Code, Codex, OpenCode, Goose, and every other registered agent with a documented MCP format except GitHub Copilot, which Task 2 covers. Cover user/project scopes, Claude's current-project entry in `~/.claude.json`, TOML/JSONC/YAML inputs, duplicate names, declarations marked disabled, invalid shapes, malformed and oversized files, symlinked configs, generic findings, capability absence when no names parse, and command/URL/environment-value non-disclosure.
- [ ] **Step 2: Run focused tests and verify expected failures.**

Run: `pnpm build && node --test dist/test/adapters.test.js`

Expected: New MCP assertions fail because no MCP components or capability are produced.

- [ ] **Step 3: Implement client-specific extraction.** Add `mcp` and optional `profile` to `Component`. Extract only keys from documented config objects, add one component per declaration, retain each config's evidence scope, and add `mcp-servers` only when at least one name is extracted. Pass `cwd` into parsing for project-keyed Claude Code entries. Add Goose's documented YAML path to config parsing using the `yaml` package; reject parse errors through the existing generic `malformed-config` finding. Add the documented Windows Goose config path.
- [ ] **Step 4: Run focused tests.**

Run: `pnpm build && node --test dist/test/adapters.test.js`

Expected: All adapter tests pass; report JSON contains no configured command, URL, argument, header, or environment value.

- [ ] **Step 5: Commit the task.**

```bash
git add src/model.ts src/adapters package.json pnpm-lock.yaml test/adapters.test.ts
git commit -m "feat: inventory configured MCP servers"
```

### Task 2: VS Code profiles and Copilot attribution

**Files:**

- Create: `src/adapters/vscode.ts`
- Modify: `src/cli.ts`
- Modify: `src/adapters/copilot.ts`
- Modify: `src/adapters/shared.ts` to expose the bounded config-object parser to the custom adapter
- Test: `test/adapters.test.ts`

**Interfaces:**

- Consumes: `parseConfigObject(path, text)` and `addMcpServers(sink, source, servers, profile?)` from Task 1, plus `ReadonlyFs.list/readText`.
- Produces: registered `vscodeAdapter`, category `developer-tool`, MCP evidence for default and saved profiles, and current-project `.vscode/mcp.json`.

- [ ] **Step 1: Write failing VS Code and Copilot tests** for stable and Insiders roots on macOS, Windows, and Linux; root `User/mcp.json`; every saved profile's `mcp.json`; project `.vscode/mcp.json`; profile labels `default` and directory ID; duplicate names; bounded profile enumeration; ignored unsupported profile roots; configuration-only `footprint` status; Copilot user config including `COPILOT_HOME`; project `.mcp.json`; and no attribution to unrelated clients such as fx.
- [ ] **Step 2: Run focused tests and verify expected failures.**

Run: `pnpm build && node --test dist/test/adapters.test.js`

Expected: VS Code MCP declarations are absent.

- [ ] **Step 3: Implement `vscodeAdapter`** as a configuration-only developer-tool adapter. Read stable and Insiders platform roots and current-project file through `ReadonlyFs`; parse editor-managed top-level `servers`; label the root profile `default` and saved profiles by directory ID. Register the adapter in `src/cli.ts`. Parse Copilot's documented user `mcp-config.json` (including `COPILOT_HOME`) and project `.mcp.json` under `copilot`, without attributing `.mcp.json` to unrelated clients.
- [ ] **Step 4: Run focused tests.**

Run: `pnpm build && node --test dist/test/adapters.test.js`

Expected: All VS Code and Copilot tests pass on the fixture platform matrix.

- [ ] **Step 5: Commit the task.**

```bash
git add src/adapters/vscode.ts src/adapters/copilot.ts src/cli.ts test/adapters.test.ts
git commit -m "feat: scan VS Code MCP profiles"
```

### Task 3: Output, documentation, and full verification

**Files:**

- Modify: `src/render/terminal.ts`
- Modify: `test/adapters.test.ts`
- Modify: `test/cli.test.ts`
- Modify: `README.md`
- Modify: `docs/ROADMAP.md`

**Interfaces:**

- Consumes: MCP component shape and `profile` label from Tasks 1–2.
- Produces: terminal MCP groups by host, scope, and profile; documented support and known gaps; JSON, Markdown, and HTML output through the existing common component model.

- [ ] **Step 1: Write failing presentation tests** for sorted MCP names grouped by host/scope/profile, long-list wrapping, `--skills` remaining skills-only, and MCP components appearing in JSON, Markdown, and HTML.
- [ ] **Step 2: Run focused tests and verify expected failures.**

Run: `pnpm build && node --test dist/test/adapters.test.js dist/test/cli.test.js`

Expected: Terminal output omits MCP groups or output-format assertions fail.

- [ ] **Step 3: Update terminal rendering and docs.** Show concise MCP names with profile labels. Document “configured” rather than “installed” or “running,” supported paths/formats, scope behavior, and explicitly unverified or unsupported clients. Update the roadmap's MCP coverage notes.
- [ ] **Step 4: Run focused and full verification.**

Run: `pnpm test`

Expected: All tests pass.

Run: `pnpm check`

Expected: Formatting and lint checks pass.

Run: `git diff --check`

Expected: No whitespace errors.

- [ ] **Step 5: Commit the task.**

```bash
git add src/render/terminal.ts test/adapters.test.ts test/cli.test.ts README.md docs/ROADMAP.md
git commit -m "docs: describe MCP inventory coverage"
```
