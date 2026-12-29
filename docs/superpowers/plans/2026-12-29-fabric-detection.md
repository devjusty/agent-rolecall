# Fabric Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Detect Fabric as a developer tool from its Homebrew formula or executable on `PATH`.

**Architecture:** Add Fabric to the curated catalog and reuse existing Homebrew and generic executable detection. Keep package evidence and executable evidence merged under one tool ID; document unsupported install methods.

**Tech Stack:** TypeScript, Node.js `node:test`, Biome.

**Spec:** `docs/superpowers/specs/2026-12-29-fabric-detection-design.md`

## Global Constraints

- Keep detection read-only and offline.
- Use catalog mappings; do not add a dedicated adapter.
- Keep existing package identifiers and tool IDs unchanged.
- Record the user-visible detection under `Unreleased`.
- Do not add filesystem or installer discovery, read Fabric configuration, or execute Fabric.
- Do not detect Arch AUR, Winget, or off-`PATH` Go/installer installs.
- Do not change CLI flags, report schema, or package-manager probing.

## Review Focus

- Homebrew formula `fabric-ai` maps to Fabric; formula `fabric` and npm/pnpm `fabric-ai` do not. Test in `test/sources.test.ts`.
- `fabric` and `fabric-ai` executables on `PATH` map to one installed Fabric tool with both paths. Test in `test/adapters.test.ts`.
- No package metadata or executable evidence produces no Fabric tool. Test in `test/adapters.test.ts`.

---

### Task 1: Detect Fabric

**Files:**

- Modify: `src/catalog.ts`
- Test: `test/sources.test.ts`
- Test: `test/adapters.test.ts`
- Modify: `CHANGELOG.md`
- Modify: `README.md`
- Modify: `docs/developer-tools.md`
- Modify: `docs/development/ROADMAP.md`

**Interfaces:**

- Consumes: `classify(source, name)` and existing `homebrewAdapter` and `genericAdapter` scan behavior.
- Produces: catalog entry `id: 'fabric'`, `name: 'Fabric'`, `category: 'developer-tool'`, Homebrew formula `fabric-ai`, executables `fabric` and `fabric-ai`.

- [ ] **Step 1: Write failing package and executable tests**

In `test/sources.test.ts`, add a Fabric package test that asserts `homebrew-formula/fabric-ai` maps to `fabric`; `homebrew-formula/fabric`, `homebrew-cask/fabric-ai`, and npm/pnpm `fabric-ai` do not. Assert the catalog fields and scan an installed `fabric-ai` Homebrew formula into one installed tool with `installSources: ['homebrew']`.

In `test/adapters.test.ts`, add a Fabric test using the existing fixture. Assert an empty scan has no Fabric tool. Create executable files named `fabric` and `fabric-ai` on `PATH`, provide installed Homebrew `fabric-ai` metadata, and scan with `homebrewAdapter` and `genericAdapter`. Assert one installed Fabric tool, Homebrew install source, and both executable evidence paths.

- [ ] **Step 2: Run focused tests and verify they fail**

Run: `npm run build && node --test dist/test/sources.test.js dist/test/adapters.test.js`

Expected: new Fabric assertions fail because the catalog has no Fabric entry; existing tests pass.

- [ ] **Step 3: Add the Fabric catalog entry**

Add one `developer-tool` entry to `src/catalog.ts` with ID `fabric`, name `Fabric`, Homebrew formula `fabric-ai`, and executables `fabric` and `fabric-ai`. Do not add npm, pnpm, dpkg, rpm, or cask mappings.

- [ ] **Step 4: Run focused tests and verify they pass**

Run: `npm run build && node --test dist/test/sources.test.js dist/test/adapters.test.js`

Expected: both test files pass, including Fabric formula classification, negative package classification, empty scan, and merged package/executable evidence.

- [ ] **Step 5: Update user and development documentation**

Add Fabric under `Unreleased` in `CHANGELOG.md`. Add Fabric alphabetically to the README developer-tool list and `docs/developer-tools.md`, listing `fabric` and `fabric-ai` executables and Homebrew formula `fabric-ai`. In `docs/development/ROADMAP.md`, move Fabric detection to Done and state that AUR, Winget, and off-`PATH` Go/installer installs remain undetected.

- [ ] **Step 6: Run the full test suite and lint**

Run: `npm test`

Expected: all tests pass.

Run: `npm run check`

Expected: Biome checks all files without errors.

- [ ] **Step 7: Run the Fallow audit**

Run: `fallow audit --format json --quiet --explain --gate-marker agent`

Expected: audit verdict is `pass`.

- [ ] **Step 8: Commit the task**

Run Fallow audit again if any files change after Step 7. Commit only task files with message `feat: detect Fabric`.
