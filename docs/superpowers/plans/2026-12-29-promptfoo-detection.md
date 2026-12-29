# Promptfoo Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Detect Promptfoo as a developer tool from its Homebrew/npm/pnpm package or `promptfoo` executable.

**Architecture:** Add one Promptfoo entry to the curated catalog. Reuse existing Homebrew, npm, pnpm, and generic executable detection; preserve one tool entry when evidence sources combine.

**Tech Stack:** TypeScript, Node.js `node:test`, Biome.

**Spec:** `docs/superpowers/specs/2026-12-29-promptfoo-detection-design.md`

## Global Constraints

- Preserve the read-only, offline scan model.
- Use exact catalog package mappings and existing npm, pnpm, Homebrew, and executable detectors.
- Do not add a pip/pipx package source or inspect Python environments.
- Do not detect ephemeral `npx` use or off-`PATH` installations.
- Do not detect the short `pf` alias, which is too generic to use as standalone evidence.
- Do not add a dedicated adapter, filesystem discovery, configuration reads, or execution.
- Do not change CLI flags, report schema, or package-manager probing.

## Review Focus

- Homebrew formula `promptfoo` and npm/pnpm package `promptfoo` map to Promptfoo; unrelated sources and `pf` do not. Test package classification in `test/sources.test.ts`.
- `promptfoo` on `PATH` marks Promptfoo installed, while `pf` alone does not. Test both executable-only scans in `test/adapters.test.ts`.
- Package plus executable evidence yields one Promptfoo entry, and no evidence yields none. Test both scan results in `test/adapters.test.ts`.

---

### Task 1: Detect Promptfoo

**Files:**

- Modify: `src/catalog.ts`
- Test: `test/sources.test.ts`
- Test: `test/adapters.test.ts`
- Modify: `CHANGELOG.md`
- Modify: `README.md`
- Modify: `docs/developer-tools.md`
- Modify: `docs/development/ROADMAP.md`

**Interfaces:**

- Consumes: `classify(source, name)` and existing Homebrew, npm, pnpm, and generic adapter scan behavior.
- Produces: catalog entry `id: 'promptfoo'`, `name: 'Promptfoo'`, `category: 'developer-tool'`, Homebrew formula `promptfoo`, npm/pnpm package `promptfoo`, executable `promptfoo`.

- [ ] **Step 1: Write failing package and executable tests**

In `test/sources.test.ts`, add a Promptfoo package test. Assert Homebrew formula `promptfoo`, npm package `promptfoo`, and pnpm package `promptfoo` map to `promptfoo`; reject `homebrew-cask/promptfoo` and npm/pnpm package `pf`. Assert the catalog category, exact package mappings, and executable list. Scan installed Homebrew, npm, and pnpm metadata together and assert one installed Promptfoo tool with all three install sources.

In `test/adapters.test.ts`, add Promptfoo fixture coverage. Assert an empty scan has no Promptfoo tool. Scan with only an executable named `promptfoo` on `PATH` and assert one installed Promptfoo tool with that executable path. Scan with only `pf` on `PATH` and assert no Promptfoo tool. Finally, scan with Homebrew formula metadata plus `promptfoo` on `PATH`; assert exactly one Promptfoo tool retains Homebrew and executable evidence.

- [ ] **Step 2: Run focused tests and verify they fail**

Run: `npm run build && node --test dist/test/sources.test.js dist/test/adapters.test.js`

Expected: new Promptfoo assertions fail because the catalog has no Promptfoo entry; existing tests pass.

- [ ] **Step 3: Check catalog boundaries and add the Promptfoo entry**

Run: `fallow guard src/catalog.ts`

Expected: catalog edit is allowed by applicable architecture rules.

Add one `developer-tool` entry to `src/catalog.ts` with ID `promptfoo`, name `Promptfoo`, Homebrew formula `promptfoo`, npm/pnpm package `promptfoo`, and executable `promptfoo`. Do not add `pf` or Python package mappings.

- [ ] **Step 4: Run focused tests and verify they pass**

Run: `npm run build && node --test dist/test/sources.test.js dist/test/adapters.test.js`

Expected: both test files pass, including exact package mappings, executable-only evidence, ignored `pf`, merged evidence, and no-evidence behavior.

- [ ] **Step 5: Update user and development documentation**

Add Promptfoo under `Unreleased` in `CHANGELOG.md`. Add Promptfoo alphabetically to the README developer-tool list and `docs/developer-tools.md`, listing executable `promptfoo`, npm/pnpm package `promptfoo`, and Homebrew formula `promptfoo`. In `docs/development/ROADMAP.md`, move Promptfoo detection to Done and document that Python package metadata, `pf`, ephemeral `npx`, and off-`PATH` installs remain unsupported. Preserve the existing Fabric roadmap clarification and the moved pip/pipx roadmap item.

- [ ] **Step 6: Run the full test suite and lint**

Run: `npm test`

Expected: all tests pass.

Run: `npm run check`

Expected: Biome checks all files without errors.

- [ ] **Step 7: Run the Fallow audit**

Run: `fallow audit --format json --quiet --explain --gate-marker agent`

Expected: audit verdict is `pass`.

- [ ] **Step 8: Commit the task**

Run Fallow audit again if any files change after Step 7. Commit only task files with message `feat: detect Promptfoo`.
