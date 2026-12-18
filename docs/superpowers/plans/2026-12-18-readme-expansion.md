# README Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the terse README into an accurate first-run guide for Agent Inventory.

**Architecture:** Documentation-only change in `README.md`, using the CLI, catalog, report model, renderers, and probe as source of truth. No product code or documentation-only assertion tests.

**Tech Stack:** Markdown; existing Node.js CLI and test suite.

**Spec:** `docs/superpowers/specs/2026-12-18-readme-expansion-design.md`

## Global Constraints

- Node.js 22+; package publication is not established.
- Scan only current user home and current working directory, offline and read-only.
- Identify agents and curated tools exactly as the current catalog and adapters do; absence from report does not prove absence on host.
- Document safe reporting limitations, not a guarantee of comprehensive secret removal.
- Edit `README.md` only for the deliverable.

## Review Focus

- An example command must use a supported `--format` value and must not imply npx works before publication.
- An illustrated report must be explicitly labeled illustrative, not host output.
- `installed` versus `footprint` must match the report model; don't claim a config alone proves installation.
- Package-source results can be unavailable independently of PATH/config discovery, especially on Windows.
- `--audit` expands terminal findings; JSON/Markdown/HTML already include them.

---

### Task 1: Expand README

**Files:**

- Modify: `README.md`

**Interfaces:**

- Consumes: `src/cli.ts` flags/exit behavior; `src/catalog.ts` product identities; `src/model.ts` report shape; `src/probe.ts` package scan constraints; `src/render/{terminal,markdown,html}.ts` visible sections.
- Produces: a README with quick start and illustrative output, option/format reference, detector scope and support table, report interpretation, safety/limitations, local development.

- [ ] **Step 1: Verify source-of-truth behavior**

Run: `node bin/agent-inventory.mjs --help` and read the named source files.
Expected: usage includes `terminal|json|md|html`, `--output`, `--audit`, `--help`, `--version`; catalog lists 12 agents/tools.

- [ ] **Step 2: Rewrite README.md**

Make the quick start executable from a clone (`npm install`, `npm run build`, `node bin/agent-inventory.mjs`), with npx described as a future use after publication rather than a guaranteed current installation path. Include one short explicitly illustrative terminal report. Add an options table, the twelve catalog identities (ten agents and two developer tools), scope and package mapping, status/evidence/findings/JSON schema explanations, safety and limits, and local development/test commands. Avoid undocumented feature claims and machine-specific real output.

- [ ] **Step 3: Verify commands and documentation diff**

Run: `npm test`, `node bin/agent-inventory.mjs --help`, `git diff --check`.
Expected: full test suite passes; help matches the README; diff check has no errors.

- [ ] **Step 4: Commit README**

Run: `git add -- README.md && git commit -m "docs: expand CLI README"`.
Expected: commit contains only `README.md`.
