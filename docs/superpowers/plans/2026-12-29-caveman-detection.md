# Caveman Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Detect installed Caveman CLI as a developer tool through existing package and PATH scanners.

**Architecture:** Register Caveman in `src/catalog.ts` with package and executable evidence. Existing package sources and `genericAdapter` will detect and merge those signals.

**Tech Stack:** TypeScript, Node.js built-in test runner, existing scanner and catalog.

**Spec:** `docs/superpowers/specs/2026-12-29-caveman-detection-design.md`

## Global Constraints

- Keep all detection read-only and use existing package-manager and PATH checks.
- Treat the package name and executable as Caveman evidence; do not infer installation from generic skill names.
- Add focused tests for package classification and executable-based developer-tool detection.
- Do not change JSON schema or CLI flags.

## Review Focus

- npm and pnpm package `@caveman-ai/cli` map to one Caveman tool; test classification and source merging.
- Unscoped or unrelated package names do not map to Caveman; test negative classifications.
- `caveman` on PATH yields one installed developer-tool entry; test `genericAdapter` scan.
- No package or executable evidence yields no Caveman tool; test empty scan.

---

### Task 1: Register and verify Caveman detection

**Files:**

- Modify: `src/catalog.ts`
- Modify: `test/sources.test.ts`
- Modify: `test/adapters.test.ts`
- Modify: `CHANGELOG.md`

**Interfaces:**

- Consumes: `catalog`, `classify(source, packageName)`, and `genericAdapter` existing interfaces.
- Produces: catalog entry `{ id: 'caveman', name: 'Caveman', category: 'developer-tool', packages: { npm: ['@caveman-ai/cli'], pnpm: ['@caveman-ai/cli'] }, executables: ['caveman'] }`.

- [ ] **Step 1: Add failing package-classification tests**

In `test/sources.test.ts`, assert npm and pnpm `@caveman-ai/cli` classify to `caveman`; assert npm and pnpm `caveman` do not classify. Assert catalog category, package map, and executable list match the interface above. Scan fixtures containing the package in both npm and pnpm output; assert one installed `caveman` tool with install sources `['npm', 'pnpm']`.

- [ ] **Step 2: Run source tests and verify failure**

Run: `npm run build && node --test dist/test/sources.test.js`
Expected: FAIL because Caveman is not in the catalog.

- [ ] **Step 3: Add failing executable detection test**

In `test/adapters.test.ts`, add executable `caveman` to a fixture PATH, scan with `genericAdapter`, and assert exactly one installed tool with id `caveman` and category `developer-tool`. Assert a scan without the executable does not include Caveman.

- [ ] **Step 4: Run adapter test and verify failure**

Run: `npm run build && node --test dist/test/adapters.test.js`
Expected: FAIL because `caveman` is not a catalog executable.

- [ ] **Step 5: Add Caveman catalog entry**

Add the exact entry from the produced interface to `src/catalog.ts`. Do not add a new adapter or filesystem probe.

- [ ] **Step 6: Add changelog entry**

Under `Unreleased` → `Added` in `CHANGELOG.md`, state that Caveman’s npm/pnpm package and `caveman` executable are detected as a developer tool.

- [ ] **Step 7: Run focused and full verification**

Run: `npm test`
Expected: PASS.

Run: `npm run check`
Expected: PASS.

- [ ] **Step 8: Commit scoped changes**

```bash
git add src/catalog.ts test/sources.test.ts test/adapters.test.ts CHANGELOG.md
git commit -m "feat: detect Caveman CLI"
```
