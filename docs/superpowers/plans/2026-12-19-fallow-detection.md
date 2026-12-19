# Fallow Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Detect Fallow installation and project configuration while reporting installation and footprint independently for every tool.

**Architecture:** Replace the overloaded tool/comparison status with `installed` and `footprint` booleans derived from evidence. Add Fallow to the curated developer-tool catalog and detect documented project config files through the existing read-only footprint path; render both booleans without changing schema version 1.

**Tech Stack:** TypeScript, Node.js 22+, `node:test`, existing catalog, adapters, and renderers.

**Spec:** `docs/superpowers/specs/2026-12-19-fallow-detection-design.md`

## Global Constraints

- Keep `Report.schemaVersion` at `1`.
- Set `installed` from executable, extension, or package evidence.
- Set `footprint` from configuration or directory evidence.
- Scan only documented Fallow config files in the current project root: `.fallowrc.json`, `.fallowrc.jsonc`, `fallow.toml`, `.fallow.toml`.
- Do not map an unverified Homebrew formula.
- Do not treat `.fallow/` cache data or `fallow-mcp` as Fallow CLI evidence.
- Preserve read-only, offline scanning and existing filesystem bounds.

## Review Focus

- Installed Fallow with project config must report both booleans true; test merged executable/package and config evidence.
- Config-only Fallow must report `installed: false`, `footprint: true`; test each supported config filename.
- Installed-only Fallow must report `installed: true`, `footprint: false`; test executable and package evidence independently.
- `.fallow/` without a recognized config must not create a Fallow tool; test cache-only projects.
- Every renderer must show installed and footprint state while JSON preserves `schemaVersion: 1`; test both, including combined evidence.

---

### Task 1: Separate Installed and Footprint State

**Files:**

- Modify: `src/model.ts`
- Modify: `src/fs.ts`
- Modify: `src/scan.ts`
- Modify: `src/audit.ts`
- Modify: `src/adapters/shared.ts`
- Modify: `src/adapters/generic.ts`
- Modify: `src/adapters/fx.ts`
- Modify: `src/adapters/vscode.ts`
- Modify: `src/sources/shared.ts`
- Modify: `src/sources/managed.ts`
- Modify: `src/render/terminal.ts`
- Modify: `src/render/shared.ts`
- Modify: `src/render/markdown.ts`
- Modify: `src/render/html.ts`
- Modify: `src/render/json.ts`
- Test: `test/core.test.ts`
- Test: `test/audit.test.ts`
- Test: `test/render.test.ts`
- Test: `test/sources.test.ts`
- Test: `test/adapters.test.ts`
- Test: `test/cli.test.ts`
- Test: `test/fs.test.ts`

**Interfaces:**

- Consumes: existing `Evidence.kind` values `executable`, `extension`, `config`, `directory`, and `package`.
- Produces: `Tool.installed: boolean`, `Tool.footprint: boolean`, and matching fields on `Comparison.tools[]`. Remove `Tool.status` and comparison `status`.

- [ ] **Step 1: Write failing model, merge, comparison, and rendering tests**

Update Tool and comparison fixtures to use the proposed booleans; leave component-level `status` fixtures unchanged. Assert installed-only, footprint-only, and combined evidence states. Assert every adapter/source producer and merge preserves both booleans, comparison serializes both, JSON remains schema version 1, and terminal/Markdown/HTML label both states.

- [ ] **Step 2: Run focused tests and verify failure**

Run: `pnpm build && node --test dist/test/core.test.js dist/test/audit.test.js dist/test/render.test.js dist/test/sources.test.js dist/test/adapters.test.js dist/test/cli.test.js dist/test/managed.test.js dist/test/fs.test.js`
Expected: FAIL because existing model, merge, comparison, and renderers still expose `status`.

- [ ] **Step 3: Derive and propagate independent booleans**

Derive `installed` from executable, extension, or package evidence and `footprint` from config or directory evidence. Update every Tool/report producer and merge in the listed adapter, source, scan, audit, and model files. Preserve `fxAdapter` evidence merging. Do not change component-level `status` fields.

- [ ] **Step 4: Render both states in every output format**

Update terminal, shared status formatting, Markdown, HTML, and JSON output to expose both booleans. Preserve existing footprint basis details and keep `schemaVersion: 1`.

- [ ] **Step 5: Run focused and full verification**

Run: `pnpm build && node --test dist/test/core.test.js dist/test/audit.test.js dist/test/render.test.js dist/test/sources.test.js dist/test/adapters.test.js dist/test/cli.test.js dist/test/managed.test.js dist/test/fs.test.js`
Expected: focused tests pass with installed-only, footprint-only, and combined states.

Run: `pnpm test`
Expected: full suite passes.

Run: `pnpm check && git diff --check`
Expected: both commands pass.

- [ ] **Step 6: Commit Task 1**

```bash
git add src/model.ts src/fs.ts src/scan.ts src/audit.ts src/adapters/shared.ts src/adapters/generic.ts src/adapters/fx.ts src/adapters/vscode.ts src/sources/shared.ts src/sources/managed.ts src/render/terminal.ts src/render/shared.ts src/render/markdown.ts src/render/html.ts src/render/json.ts test/core.test.ts test/audit.test.ts test/render.test.ts test/sources.test.ts test/adapters.test.ts test/cli.test.ts test/managed.test.ts test/fs.test.ts docs/superpowers/plans/2026-12-19-fallow-detection.md
git commit -m "refactor: report installation and footprint independently"
```

### Task 2: Detect Fallow

**Files:**

- Modify: `src/catalog.ts`
- Modify: `src/cli.ts`
- Create: `src/adapters/fallow.ts`
- Modify: `docs/developer-tools.md`
- Modify: `docs/ROADMAP.md`
- Modify: `README.md`
- Test: `test/adapters.test.ts`
- Test: `test/sources.test.ts`

**Interfaces:**

- Consumes: Task 1 `Tool.installed` / `Tool.footprint` fields and independent merge behavior.
- Produces: Fallow developer-tool detection from executable/package evidence and project-root config footprint evidence.

- [ ] **Step 1: Write failing Fallow detection and package tests**

Test executable detection, npm/pnpm package classification, each of the four documented project config filenames, config-only state, installed-only state, combined state, and `.fallow/` cache exclusion. Assert no Homebrew package mapping or `fallow-mcp` attribution.

- [ ] **Step 2: Run focused tests and verify failure**

Run: `pnpm build && node --test dist/test/adapters.test.js dist/test/sources.test.js`
Expected: FAIL because Fallow is absent from the catalog and has no project config detector.

- [ ] **Step 3: Add curated Fallow installation and footprint detection**

Add catalog entry `fallow` as a developer tool with executable `fallow` and npm/pnpm package `fallow`. Create and export `fallowAdapter` from `src/adapters/fallow.ts`, using the existing footprint-adapter pattern for project-root `.fallowrc.json`, `.fallowrc.jsonc`, `fallow.toml`, and `.fallow.toml`. Register `fallowAdapter` in `src/cli.ts` so scan merging combines installation and config evidence by tool ID.

- [ ] **Step 4: Document Fallow coverage**

Add Fallow to `docs/developer-tools.md` and the README catalog, describing executable/package detection and the four supported project config files. Update `docs/ROADMAP.md` Done and Not covered sections. Do not claim Homebrew support or detect `.fallow/` or `fallow-mcp`.

- [ ] **Step 5: Run focused and full verification**

Run: `pnpm build && node --test dist/test/adapters.test.js dist/test/sources.test.js`
Expected: focused detection and package tests pass.

Run: `pnpm test`
Expected: full suite passes.

Run: `pnpm check && git diff --check`
Expected: both commands pass.

- [ ] **Step 6: Commit Task 2**

```bash
git add src/catalog.ts src/cli.ts src/adapters/fallow.ts docs/developer-tools.md docs/ROADMAP.md README.md test/adapters.test.ts test/sources.test.ts
git commit -m "feat: detect Fallow installation and config"
```
