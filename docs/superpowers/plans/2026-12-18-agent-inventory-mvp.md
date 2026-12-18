# Agent Inventory MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship an npm-installable, npx-runnable, read-only CLI that inventories coding agents and curated developer tools, audits available configuration, and outputs terminal, JSON, Markdown, or self-contained HTML.

**Architecture:** A scanner supplies explicit home/cwd/platform/PATH context to ecosystem and package-source adapters. A curated catalog maps package identifiers to product IDs; the scanner merges installation and configuration evidence into one redacted, provenance-bearing report and runs shared audit/comparison rules. Renderers consume only that report; fixtures model host operating systems without touching a developer's real home.

**Tech Stack:** Node.js 22+, TypeScript, npm, Node's built-in test runner, filesystem/path APIs; a small JSONC/TOML parser only if the corresponding adapter needs it. No browser build step or network dependency at scan time.

**Spec:** `docs/superpowers/specs/2026-12-18-agent-inventory-design.md`

## Global Constraints

- Support Linux, macOS, and Windows, with graceful degradation where a path or tool is unavailable.
- Scan the user's home directory and the current working directory only, not sibling projects or historical snapshots.
- Never execute discovered hooks, plugins, config code, or arbitrary third-party binaries; PATH inspection is metadata-only.
- Explicitly supported package-manager metadata commands are allowed, bounded by time and output size; never install, update, or query a registry.
- Do not require network access during inventory or rendering.
- Discover curated developer tools through Homebrew, npm, and pnpm, including Herdr (`herdrdev/herdr`) and Agent Browser (`vercel-labs/agent-browser`); do not list all packages.
- Treat Cursor, Grok, Windsurf, and Devin as separate products; never infer one from another.
- Redact sensitive values before any renderer receives the report; do not copy raw config contents into the report.
- Distinguish evidence from inference and supported from generic findings; preserve path, detector, and confidence.
- Compare tool presence, capabilities, and audit findings, not raw configuration values.
- Markdown must be readable as plain text and render cleanly in common viewers; a self-contained HTML file must open locally without fetching external assets.
- Missing files are normal; unreadable/malformed files are findings, not whole-scan crashes.

## Review Focus

- A home with only stale config but no executable/editor evidence must say "configuration footprint," not falsely "installed": Task 2.
- A JSON/Markdown/HTML report containing token-like keys, hook commands, or credential-bearing paths must not expose their values: Task 3.
- Windows PATH entries, PATHEXT, and user directory paths must discover binaries without shell execution: Task 2.
- A JSONC comment/trailing comma or malformed TOML must not crash or silently erase other adapters' findings: Task 5.
- HTML special characters in names/paths must be escaped, and the report must be offline-readable: Task 7.
- Markdown metacharacters in discovered names/paths must not break tables or headings: Task 7.
- A failed or absent package manager must not erase other results or trigger network access: Task 4.

---

## File map

- `package.json`, `tsconfig.json`, `.gitignore`, `README.md`: package/bin/build/test contract and user documentation.
- `src/model.ts`: shared `Report`, `Tool`, `Evidence`, `Component`, `Finding`, `Comparison`, and adapter types.
- `src/fs.ts`: injected, read-only discovery helpers (bounded path listing, text reading, PATH executable lookup).
- `src/probe.ts`: allowlisted, bounded, read-only package-manager metadata probes with an injectable runner.
- `src/catalog.ts`: curated product IDs, package identifiers, executable names, category, and explicit matching.
- `src/sources/{homebrew,npm,pnpm}.ts`: parse installed package metadata from supported sources.
- `src/scan.ts`: adapter orchestration and deduplication.
- `src/redact.ts`: safe normalization of metadata and values before output.
- `src/audit.ts`: shared findings and cross-tool comparison.
- `src/adapters/{claude,opencode,codex,cursor,windsurf,devin,grok,cline,generic}.ts`: ecosystem-owned paths and evidence extraction; separate named adapters for distinct products, even where evidence is limited.
- `src/render/{terminal,json,markdown,html}.ts`: four projections of the same report.
- `src/cli.ts`, `bin/agent-inventory.mjs`: argument handling and published executable.
- `test/{core,fs,audit,sources,adapters,render,cli}.test.ts`, `test/fixtures/`: synthetic home/cwd/platform and package-manager output coverage.

## Task 1: Runnable package and normalized contract

**Files:** Create package/build files, `src/model.ts`, `src/scan.ts`, `test/core.test.ts`, initial README.

**Interfaces:**

- `ScanContext = { home: string; cwd: string; platform: NodeJS.Platform; env: NodeJS.ProcessEnv; fs: ReadonlyFs; probe: MetadataProbe }`
- `Evidence = { path: string; detector: string; confidence: 'confirmed' | 'inferred'; scope: 'user' | 'project' | 'system'; kind: 'executable' | 'extension' | 'config' | 'directory' | 'package' }`
- `Component = { kind: 'skill' | 'hook' | 'plugin' | 'cli' | 'config'; name: string; source: Evidence; referencedPath?: string; status?: 'present' | 'missing' | 'unverified' }`
- `Tool = { id: string; name: string; category: 'agent' | 'developer-tool'; status: 'installed' | 'footprint'; evidence: Evidence[]; components: Component[]; capabilities: string[]; version?: string; installSources: string[] }`
- `Finding = { code: string; severity: 'info' | 'warning' | 'error'; message: string; toolId?: string; path?: string }`
- `Report = { schemaVersion: 1; generatedAt: string; scope: { home: string; cwd: string; platform: string }; tools: Tool[]; findings: Finding[]; comparison: Comparison }`
- `Adapter = { id: string; scan(context: ScanContext): Promise<{ tools: Tool[]; findings: Finding[] }> }`
- `scan(context: ScanContext, adapters: Adapter[]): Promise<Report>`

- [ ] **Step 1: Add minimal test/build scaffolding and write the failing test** in `test/core.test.ts`: two fake adapters return overlapping evidence for one tool; assert one deduplicated tool and merged install sources, deterministic order, `schemaVersion === 1`, and an adapter exception produces an error finding without suppressing the other adapter's result. Compile TypeScript to `dist/` and run `node --test dist/test/*.test.js`.
- [ ] **Step 2: Run `npm run build && node --test dist/test/core.test.js`**; expect failure for absent implementation.
- [ ] **Step 3: Complete package metadata and implement the interfaces and `scan`**; use an injectable clock or normalize `generatedAt` in tests. Set `bin` and build output so the package binary can run after build. Initialize git only if the directory remains unversioned.
- [ ] **Step 4: Run `npm run build && node --test dist/test/core.test.js`**; expect PASS and a runnable output entry point.
- [ ] **Step 5: Commit the task's files by path** if git is initialized.

## Task 2: Safe filesystem evidence and installation status

**Files:** Create `src/fs.ts`, `test/fs.test.ts`; refine `src/model.ts` and `src/scan.ts` as needed.

**Interfaces:** `createReadonlyFs(): ReadonlyFs`; `ReadonlyFs` exposes `stat`, `readText`, `list` on explicit paths with bounded reads, and `findOnPath(name, context): Promise<string[]>`; missing files return no evidence, permission/read failures are typed results. `installationStatus(evidence: Evidence[]): Tool['status']` recognizes executable, editor-extension, or package evidence as installed; config-only is footprint.

- [ ] **Step 1: Write failing fixture tests**: config-only yields `footprint`; package or executable evidence yields `installed`; a missing location is ignored; an unreadable config yields a finding; Linux/macOS PATH and Windows PATH/PATHEXT resolve candidates without spawning processes; a symlink outside the requested roots is not traversed for recursive discovery.
- [ ] **Step 2: Run `npm run build && node --test dist/test/fs.test.js`**; expect failure.
- [ ] **Step 3: Implement `ReadonlyFs` and `installationStatus`**; constrain scans to explicit adapter paths and immediate child entries, cap file bytes/depth, and do not run executables.
- [ ] **Step 4: Run `npm run build && node --test dist/test/fs.test.js`**; expect PASS.
- [ ] **Step 5: Commit the task's files by path.**

## Task 3: Safe report and shared audit/comparison

**Files:** Create `src/redact.ts`, `src/audit.ts`, `test/audit.test.ts`; modify `src/scan.ts`.

**Interfaces:** `sanitizeReport(report: Report): Report`; `audit(tools: Tool[], findings: Finding[]): Finding[]`; `compare(tools: Tool[], findings: Finding[]): Comparison`, where `Comparison` contains per-tool presence/status, sorted capability names, and finding counts by severity. No raw config values exist in `Tool` or `Report`.

- [ ] **Step 1: Write failing tests**: normalize duplicate components by kind/name/path; flag a missing referenced skill/hook and malformed config; compare two tools by presence/capabilities/finding counts, never contents; sanitize token-like key/value text, embedded credentials, hook command strings, and HTML/JSON-visible paths; preserve safe provenance with a redaction marker where necessary.
- [ ] **Step 2: Run `npm run build && node --test dist/test/audit.test.js`**; expect failure.
- [ ] **Step 3: Implement shared rules and sanitize before returning from `scan`**; do not log raw read errors or include config text in finding messages. A developer tool without an agent adapter has empty agent capabilities, not an audit error.
- [ ] **Step 4: Run `npm run build && node --test dist/test/audit.test.js dist/test/core.test.js`**; expect PASS.
- [ ] **Step 5: Commit the task's files by path.**

## Task 4: Package-source adapters and curated catalog

**Files:** Create `src/probe.ts`, `src/catalog.ts`, `src/sources/{homebrew,npm,pnpm}.ts`, `test/sources.test.ts`, fixtures; modify `src/scan.ts`.

**Interfaces:** `MetadataProbe.run(source: 'homebrew' | 'npm' | 'pnpm'): Promise<{ stdout: string; error?: string }>`; `createMetadataProbe(env: NodeJS.ProcessEnv): MetadataProbe` runs only fixed argv allowlists with a timeout and output cap; `CatalogEntry = { id: string; name: string; category: Tool['category']; packages: Partial<Record<'homebrew-formula' | 'homebrew-cask' | 'npm' | 'pnpm', string[]>>; executables: string[] }`; `classify(source: string, packageName: string): CatalogEntry | undefined`; each source exports `adapter: Adapter`.

- [ ] **Step 1: Write failing tests** in `test/sources.test.ts`: Homebrew formula/cask, npm global top-level and pnpm global top-level fixtures resolve only known catalog entries; Herdr from formula `herdr` or PATH `herdr` is one developer tool; Agent Browser from formula `agent-browser`, npm/pnpm package `agent-browser`, or PATH `agent-browser` is one developer tool; duplicate package evidence for a known agent merges with its configuration record, retaining installation sources and leaving version ambiguous when versions differ; unknown package names stay out; absent manager and nonzero/malformed output yield bounded findings without losing other adapters; fake runner verifies only documented read-only list argv is used and no network/install commands are invoked.
- [ ] **Step 2: Run `npm run build && node --test dist/test/sources.test.js`**; expect failure.
- [ ] **Step 3: Implement catalog, source parsers, and metadata probe**; Homebrew uses an installed-package JSON query, npm/pnpm use global top-level JSON list queries. Use a fixed allowlist of executable/argv pairs, no shell, short timeout, output byte cap, and sanitized errors. Consult current docs for exact commands and response shapes before implementation. Include the named agent identities, Herdr, and Agent Browser in the catalog, with only verified package identifiers.
- [ ] **Step 4: Run `npm run build && node --test dist/test/sources.test.js dist/test/core.test.js`**; expect PASS.
- [ ] **Step 5: Commit the task's files by path.**

## Task 5: Terminal-agent adapters

**Files:** Create `src/adapters/{claude,opencode,codex}.ts`, `test/adapters.test.ts`, fixtures; modify `src/scan.ts`.

**Interfaces:** Each file exports `adapter: Adapter` with distinct IDs `claude-code`, `opencode`, `codex`.

- [ ] **Step 1: Write failing fixture tests** for user and cwd scopes, missing/unreadable/malformed config, skills, hooks, plugin manifests/files, and config-only footprints:
  - Claude Code: `~/.claude/settings.json`, `~/.claude/skills`, `.claude/settings.json`, `.claude/settings.local.json`, `.claude/skills`, and hook/plugin references.
  - OpenCode: `~/.config/opencode/opencode.json(c)`, `opencode.json(c)`, `.opencode/opencode.json(c)`, corresponding `skills/` and `plugins/`; parse JSONC comments and trailing commas.
  - Codex: `$CODEX_HOME` or `~/.codex/config.toml`, corresponding `skills/`, project `.codex/config.toml`, and verified plugin manifests/hooks if locally present.
- [ ] **Step 2: Run `npm run build && node --test dist/test/adapters.test.js`**; expect failure.
- [ ] **Step 3: Implement adapters with narrowly scoped metadata extraction**; do not treat a directory of cached sessions as installed, and report unknown config shapes as uncertain rather than inventing capabilities. Select small parsing dependencies only if needed; consult current documentation before using their APIs.
- [ ] **Step 4: Run `npm run build && node --test dist/test/adapters.test.js`**; expect PASS.
- [ ] **Step 5: Commit the task's files by path.**

## Task 6: Editor and fallback adapters

**Files:** Create `src/adapters/{cursor,windsurf,devin,grok,cline,generic}.ts`, extend `test/adapters.test.ts` and fixtures.

**Interfaces:** Distinct adapter IDs `cursor`, `windsurf`, `devin`, `grok`, `cline`, `generic`; generic findings must not duplicate evidence claimed by a supported adapter.

- [ ] **Step 1: Write failing fixture tests**: Cursor user/project `.cursor/hooks.json`, skills and `.cursor-plugin/plugin.json`; Cline `~/.cline` settings/skills/hooks/plugins and project `.cline`/`.clinerules`/`.agents/skills`; Windsurf local rules/config and CLI/editor evidence when verifiable; Devin and Grok only evidenced local artifacts, otherwise no invented installation; generic unclaimed skill/agent directories marked inferred. Check no duplicate generic record and no confusion between Cursor and Grok or Windsurf and Devin. Herdr and Agent Browser PATH evidence merge into the same catalog products as their package entries.
- [ ] **Step 2: Run `npm run build && node --test dist/test/adapters.test.js`**; expect failure.
- [ ] **Step 3: Implement adapters**; document precisely which local artifacts are supported and label unsupported/uncertain dimensions. Research authoritative product docs before adding unfamiliar product-specific paths. Keep shared `.agents` files as referenced components only when a supported tool actually consumes them.
- [ ] **Step 4: Run `npm run build && node --test dist/test/adapters.test.js`**; expect PASS.
- [ ] **Step 5: Commit the task's files by path.**

## Task 7: CLI and four outputs

**Files:** Create `src/render/{terminal,json,markdown,html}.ts`, `src/cli.ts`, `bin/agent-inventory.mjs`, `test/{render,cli}.test.ts`; update `package.json`, `README.md`.

**Interfaces:** `renderTerminal(report: Report): string`, `renderJson(report: Report): string`, `renderMarkdown(report: Report): string`, `renderHtml(report: Report): string`; `run(argv: string[], io: CliIo): Promise<number>` accepts `--format terminal|json|md|html`, `--output <path>`, `--audit`, `--help`, and `--version`.

- [ ] **Step 1: Write failing tests**: default terminal overview distinguishes agents and developer tools; valid JSON with `schemaVersion: 1` and installation sources; Markdown with tool/component/comparison/finding sections and escaped table pipes/backticks/newlines in untrusted names and paths; offline HTML with the same sections and escaped `& < > " '`; `--output report.md` writes exactly one file without contaminating stdout; unknown flags return usage error; partial scans preserve report with nonzero exit only for scan-level failure, not ordinary findings; CLI `--help` works without scanning.
- [ ] **Step 2: Run `npm run build && node --test dist/test/render.test.js dist/test/cli.test.js`**; expect failure.
- [ ] **Step 3: Implement renderers, CLI, and executable entry**; `--audit` prints expanded finding detail in terminal mode, while JSON/Markdown/HTML always contain findings. Only write to an explicitly supplied output path; do not automatically open a browser. Document npx/local install examples, scanning boundary, coverage limitations, safety/redaction, and format contract (`schemaVersion: 1`).
- [ ] **Step 4: Run `npm test`, `npm run build`, `node bin/agent-inventory.mjs --help`, and `npm pack --dry-run`**; expect all pass and built entry present in package contents.
- [ ] **Step 5: Run an end-to-end scan against a synthetic home/cwd fixture** in JSON, Markdown, and HTML modes; validate JSON parses, Markdown remains readable, HTML opens offline, and none contains seeded secrets.
- [ ] **Step 6: Commit the task's files by path.**
