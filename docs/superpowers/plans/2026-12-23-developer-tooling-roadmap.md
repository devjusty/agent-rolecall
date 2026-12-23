# Developer Tooling Roadmap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve agent feedback speed and reduce friction in routine repository changes without changing product behavior.

**Architecture:** Deliver four independently reviewable phases. Measure before optimizing tests; preserve catalog and adapter responsibilities while reducing registration duplication; enforce only boundaries that match current imports; keep contributor guidance concise and link to existing docs.

**Tech Stack:** TypeScript ESM, Node.js `>=22`, `node:test`, Biome, Fallow, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-23-developer-tooling-roadmap-design.md`

## Global Constraints

- Keep TypeScript ESM and Node.js `>=22`.
- Use existing Node test, Biome, and Fallow tooling; add no dependencies.
- Keep tests on injected filesystem/probe context; do not scan the real machine.
- Do not edit generated `dist/` files.
- Preserve scanner behavior, report schema, CLI flags, exit codes, and safety guarantees.
- Do not add remote Fallow config extensions or weaken existing checks.
- Each phase must be independently reviewable and verifiable.

## Review Focus

- **Test speed:** a faster test must retain its behavior assertions and remain deterministic; compare targeted and full-suite runs before and after.
- **Registration parity:** every tool keeps its ID, name, category, package identifiers, executable names, adapter order, and opt-in LSP behavior.
- **Import direction:** boundaries must match current imports, including type-only imports, without hiding cycles or creating unnecessary exceptions.
- **Agent instructions:** new guidance must link to existing detailed docs and must not contradict `AGENTS.md`, `SECURITY.md`, or release rules.
- **Verification scope:** targeted commands must not replace `npm test`, `npm run check`, or the full Fallow architecture check.

---

### Task 1: Profile and Speed Up Slow Tests

**Files:**

- Modify: `test/cli.test.ts` only if measured changes are needed.
- Modify: `test/helpers.ts` only if a shared fixture helper removes repeated setup without obscuring test intent.

**Interfaces:**

- Consumes: current `makeTempDir(prefix: string): Promise<string>` helper and the existing synthetic-scan test fixtures.
- Produces: unchanged observable test coverage with lower measured duration for the slowest tests.

- [ ] **Step 1: Record a repeatable baseline**

Run each test three times from a fresh build:

```sh
npm run build
node --test --test-name-pattern="synthetic home and project render all formats" dist/test/cli.test.js
node --test --test-name-pattern="MCP components render across formats" dist/test/cli.test.js
npm test
```

Record durations and pass counts in the review notes. Do not commit timing output.

- [ ] **Step 2: Inspect the two expensive test bodies**

Read both named tests in `test/cli.test.ts`. Identify repeated filesystem setup, scans, and rendering work. Keep every assertion that checks output, redaction, scope, profile, sorting, or wrapping.

- [ ] **Step 3: Make the smallest measured change**

Change only setup or duplicated work that explains a measured bottleneck. Do not skip report formats, remove assertions, weaken fixtures, or add timing-sensitive assertions.

- [ ] **Step 4: Re-run targeted and full tests**

Run the three commands from Step 1 again. Confirm every test passes and compare the median targeted durations with baseline. If no safe change produces a repeatable improvement, revert the attempted optimization and record that outcome in the review.

---

### Task 2: Consolidate Tool Registration Safely

**Files:**

- Modify: `src/cli.ts`
- Modify: `src/catalog.ts`
- Modify: adapter modules only where the chosen registry API removes duplicated registration data.
- Modify: focused tests in `test/adapters.test.ts`, `test/sources.test.ts`, or `test/cli.test.ts`, according to changed contract.

**Interfaces:**

- Consumes: current `Adapter` type from `src/model.ts`, `catalog` and `classify()` from `src/catalog.ts`, and adapter ordering in `src/cli.ts`.
- Produces: one documented registration path for adapters and catalog metadata, preserving package classification and scan ordering.

- [ ] **Step 1: Add characterization tests before changing registration**

Add tests that assert:

- Every cataloged product with an adapter is registered exactly once.
- Package classification still returns the same catalog entry for each recognized package.
- Source adapters run before agent and footprint adapters.
- `lspAdapter` runs only when `--lsp` is supplied.
- Existing tool IDs, names, categories, install sources, and report JSON remain unchanged.

Run:

```sh
npm run build && node --test dist/test/adapters.test.js dist/test/sources.test.js dist/test/cli.test.js
```

Expected: all characterization tests pass against current structure.

- [ ] **Step 2: Trace import constraints**

Inspect imports among `src/catalog.ts`, `src/adapters/`, `src/sources/`, `src/cli.ts`, and `src/view.ts`. Confirm package sources can still read catalog metadata without importing adapter modules or creating cycles.

- [ ] **Step 3: Introduce the narrowest registry API**

Use a shared registry descriptor only if it removes duplicated product identity or registration lists without creating a catalog-to-adapter import cycle. Keep package metadata available to `src/sources/package-record.ts`, `src/sources/managed.ts`, `src/adapters/generic.ts`, and `src/view.ts`.

Do not migrate every adapter mechanically if the design requires widespread churn. If a safe shared descriptor cannot reduce duplication within these constraints, keep the current structure and report the concrete blocker instead of adding abstraction.

- [ ] **Step 4: Migrate registration and remove obsolete lists**

Update `src/cli.ts` and `src/catalog.ts` to consume the new registry contract. Preserve source-first ordering and the conditional LSP adapter. Keep adapter-specific detection logic in its existing adapter file.

- [ ] **Step 5: Verify behavior and code health**

Run:

```sh
npm test
npm run check
fallow architecture --format json --quiet
fallow audit --format json --quiet --gate-marker agent
```

Expected: tests and checks pass; no new cycles, boundary violations, dead code, or changed report behavior.

---

### Task 3: Enforce Existing Module Boundaries

**Files:**

- Modify: `.fallowrc.json`
- Modify: `package.json`
- Modify: `.github/workflows/test.yml`

**Interfaces:**

- Consumes: current module graph and Fallow configuration.
- Produces: explicit boundary rules, a project command for checking them, and CI enforcement.

- [ ] **Step 1: Map current imports**

Inspect imports across `src/adapters/`, `src/sources/`, `src/render/`, `src/scan.ts`, `src/view.ts`, and `src/cli.ts`. Propose boundaries that reflect current responsibilities; do not impose a new folder architecture.

- [ ] **Step 2: Configure boundaries and validate them**

Add Fallow zones and directional rules to `.fallowrc.json`. Set `boundary-violation` to `error`. Keep the existing inline `node-test` framework plugin unchanged.

Validate with:

```sh
pnpm exec fallow list --boundaries --format json --quiet
pnpm exec fallow architecture --boundaries --format json --quiet
```

Expected: every intended source file belongs to the planned zone, existing imports pass, and boundary coverage reports no unclassified files.

- [ ] **Step 3: Add a project script and CI check**

Add `fallow:architecture` in `package.json`, invoking `fallow architecture --boundaries`. Add `pnpm fallow:architecture` to `.github/workflows/test.yml` after dependency installation.

- [ ] **Step 4: Verify positive and negative boundary cases**

Run the project boundary command and the full checks. Confirm one allowed import passes and one intentionally forbidden import in a temporary, uncommitted fixture fails. Remove the temporary fixture before finishing.

Run:

```sh
npm test
npm run check
pnpm fallow:architecture
fallow audit --format json --quiet --gate-marker agent
```

Expected: all project checks pass, and the forbidden-import probe fails for the expected boundary violation.

---

### Task 4: Add a Concise Contributor Checklist

**Files:**

- Create: `docs/development/CONTRIBUTING.md`
- Modify: `AGENTS.md`
- Modify: `README.md`

**Interfaces:**

- Consumes: existing architecture, safety, testing, documentation, and release guidance.
- Produces: one short entry point for common detector changes, linked from agent and user development guidance.

- [ ] **Step 1: Write the checklist**

Add a concise checklist covering:

- Identify whether the change belongs in an adapter, package source, catalog, renderer, or CLI.
- Preserve read-only filesystem and probe safety invariants.
- Add fixture-based tests using injected context.
- Update the relevant user docs and `CHANGELOG.md` for user-visible changes.
- Run targeted tests, `npm test`, `npm run check`, and the Fallow check that applies.

Link to the existing authoritative docs instead of copying their detailed rules. Include the repo-specific single-test and single-file test commands from `AGENTS.md`.

- [ ] **Step 2: Link the checklist**

Add a short link in `AGENTS.md` near the command or architecture guidance. Add a link in the README Development section. Do not duplicate the checklist in either file.

- [ ] **Step 3: Verify links and consistency**

Check all relative links from their source files. Confirm the checklist agrees with current test commands, Fallow instructions, safety invariants, and release rules.

Run:

```sh
npm test
npm run check
pnpm fallow:architecture
fallow audit --format json --quiet --gate-marker agent
```

Expected: all checks pass and the new guidance links resolve.

---

### Final Roadmap Gate

- [ ] Review each phase independently; do not combine unrelated refactors.
- [ ] Run all commands listed in the phase being completed.
- [ ] After all phases, run `npm test`, `npm run check`, `pnpm fallow:architecture`, and `fallow audit --format json --quiet --gate-marker agent`.
- [ ] Confirm `git diff --check` passes and no generated `dist/` files are included.
