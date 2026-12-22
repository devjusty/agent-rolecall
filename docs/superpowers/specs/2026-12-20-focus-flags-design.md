# Focus Flags and Expanded Help Design

## Intent

Make the CLI's opt-in flags one consistent family. A feature flag (`--agents`, `--skills`, ...) narrows the report to that part of the inventory at full detail, in every output format, so a focused view can be saved with `--output`. `--audit` stays the single "show me everything" switch for the active view; there is no separate `--verbose`. `--help` becomes real documentation instead of one usage line.

Why now: flags grew one at a time with three different behaviors. `--audit` adds terminal detail, `--skills` swaps the terminal view but leaves JSON/Markdown/HTML untouched, and `--lsp` gates what is scanned. New flags on the roadmap need a rule to follow.

## Goals

- Seven focus flags this round: tool flags `--agents`, `--developer-tools`; component flags `--skills`, `--plugins`, `--hooks`, `--mcp`, `--lsp`.
- The focus applies to every format (terminal, JSON, Markdown, HTML) and to `--output`.
- Flags combine predictably.
- Expanded `--help` output: every option with a one-line description, the exit codes, and examples. `-help` and `-H` stay aliases.
- With no focus flag, output in every format is unchanged from today (apart from `--help` text).

## Non-goals

- `--tool <id>`, scope flags (`--user`/`--project`/`--system`), `--severity`, `--fail-on`, `--evidence`, `--compare`, `--list-tools` (later rounds; they should fit the same model).
- A `--verbose` flag.
- Color, interactive mode, or any change to scanning other than `--lsp`'s existing adapter gate.
- A full report that also includes LSP data (see `--lsp` below; possible later switch).

## Anti-goals

- A focused view hiding a failed scan: the exit code always comes from the full scan.
- A partial JSON report indistinguishable from a full one.
- Focus rules copied into each renderer.

## Constraints

- `schemaVersion` stays `1`; the new `view` field is optional and additive. It is absent when no focus flag is given.
- Everything still passes `sanitizeReport`; trimming happens after the scan, on the sanitized report.
- Exit codes unchanged: `2` bad usage, `1` incomplete scan or unwritable `--output`, `0` otherwise. A focus flag is valid usage.
- Read-only, offline scanning unchanged. Only `--lsp` changes which adapters run (as today).
- `README.md`, `usage`/help text in `src/cli.ts`, and `docs/agents.md` stay in sync (AGENTS.md rule).

## Approaches

1. **Trim once after the scan, before rendering (selected).** A pure `focusReport(report, view)` in a new `src/view.ts` applies the rules; all renderers receive the trimmed report. JSON, Markdown and HTML need no view logic; the terminal gets a generic component-section renderer.
2. **Filter inside each renderer** (rejected): the rules would be copied into four renderers and drift, especially JSON versus the human formats.
3. **Filter at scan time by running only relevant adapters** (rejected): breaks "exit code from the full scan", and component views still need every agent adapter, so it saves little.

Report shape choices considered (user picked A):

- **A. Same report shape, trimmed, marked with `view` (selected):** one schema; existing renderers and `jq` filters keep working; cost is defining the trimming rules once.
- B. A separate shape per view (rejected): a schema and Markdown/HTML renderer per flag, plus merge rules for combinations.
- C. JSON always full, only human formats focus (rejected): `--skills --format json --output` would not save a focused file, which is the point.

## Design

### Flags

| Flag                | Kind      | Selects                                                               |
| ------------------- | --------- | --------------------------------------------------------------------- |
| `--agents`          | tool      | tools with `category: 'agent'`                                        |
| `--developer-tools` | tool      | tools with `category: 'developer-tool'`                               |
| `--skills`          | component | components with `kind: 'skill'`                                       |
| `--plugins`         | component | `kind: 'plugin'`                                                      |
| `--hooks`           | component | `kind: 'hook'`                                                        |
| `--mcp`             | component | `kind: 'mcp'`                                                         |
| `--lsp`             | component | `kind: 'lsp'`; also adds the LSP adapter to the scan (unchanged gate) |

### Trimming rules (`focusReport`)

Input: the full sanitized report and the set of active flags. Output: a report of the same type.

1. **No flags:** return the report unchanged, without a `view` field.
2. **Tool filter:** if any tool flag is set, keep only tools whose category matches one of them (union of tool flags). Otherwise all tools pass.
3. **Component filter:** if any component flag is set, keep on each remaining tool only components whose kind matches one of them (union of component flags). Drop a tool only when it has no matching components **and** no finding that belongs in the view (rule 5), so an agent whose MCP config is unreadable still appears under `--mcp` with its warning. Otherwise components are untouched.
4. A kept tool keeps its `evidence`, `installed`, `footprint`, `basis`, `version`, `installSources`; `capabilities` are kept as-is (they describe the tool, not the view).
5. **Findings:** findings with no `toolId` (scan-wide, e.g. `scan-incomplete`, `adapter-error`) are always kept. A finding with a `toolId` is kept when its tool passes the tool filter and either no component flag is set, or the finding's `kinds` intersects the active component kinds. Findings without `kinds` are tool-level: they show in the full report and tool-only views, not in component views.
6. **Comparison:** recomputed from the kept tools and findings with the existing `compare()` from `src/audit.ts`.
7. **`view`:** a sorted array of the active flag names without dashes, e.g. `["agents", "skills"]`, added to the report.

Combination examples: `--agents --skills` gives agents that have skills, skills only. `--skills --lsp` gives tools with skills or LSP servers, showing both. `--agents --developer-tools` gives all tools with all components (same tools as no flag, but `view` is set).

### Model

- `Report` gains `view?: string[]`.
- `Finding` gains `kinds?: Component['kind'][]`: the component kinds a finding is about, set where the finding is created. A list because one config file can declare several kinds. Additive; `schemaVersion` stays `1`.

### Finding kinds (user picked: tag at creation, over a central code-to-view table or no tagging)

Chosen because it stays correct as the tool grows: whoever adds a finding tags it where the code knows what it was reading, and a guard test catches untagged codes, where a central table would silently drift.

| Code                                                                                                            | Emitted in                                                                        | `kinds`                                                                                                      |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `unreadable-config`, `malformed-config`, `empty-config`                                                         | `scanConfig` (`src/adapters/shared.ts`)                                           | `['mcp', 'lsp', 'plugin', 'hook']` (a config file can declare any of them; `lsp` only matters under `--lsp`) |
| same codes                                                                                                      | `readLspFile` (`src/adapters/lsp.ts`), `readIndex` (`src/adapters/lsp-claude.ts`) | `['lsp']`                                                                                                    |
| `unreadable-directory`                                                                                          | directory scans in `src/adapters/shared.ts` / `skills.ts`                         | the directory's own kind: `['skill']`, `['plugin']` or `['hook']`; none for rules dirs                       |
| `missing-reference`, `skill-link-outside-roots`                                                                 | `src/adapters/skills.ts`                                                          | `['skill']`                                                                                                  |
| `ambiguous-executable`, `malformed-package-metadata`, `package-source-unreadable`, `package-source-unavailable` | adapters/sources                                                                  | none (tool-level)                                                                                            |
| `adapter-error`, `scan-incomplete`                                                                              | `src/scan.ts`                                                                     | none (scan-wide, no `toolId`)                                                                                |

Builder: verify each emission site against this table; where a site emits a code listed here with a different meaning, follow the principle (tag with the component kinds the finding is about).

**Guard test:** a test enumerates every finding `code` literal emitted under `src/` (e.g. by scanning source text for `code:` and the helper call patterns) and fails when a code is neither tagged at its emission site nor on an explicit tool-level list in the test. Adding a new code then forces a decision.

### CLI

- `Options` replaces `skills: boolean` and `lsp: boolean` with `view: Set<FocusFlag>` (`FocusFlag` is the seven names). Each focus flag is a toggle that adds to the set; repeating a flag is harmless.
- `run()` scans (with the LSP adapter only when `lsp` is in the view), then `focusReport()`, then renders. The exit code is computed from the full report before trimming.
- `usage` (the short line printed with usage errors) lists all options compactly. `--help`/`-help`/`-H` print the expanded help below.

### Expanded help text

Exact layout is the builder's call within this content:

```
Usage: agent-inventory [options]

Inventory coding agents and developer tools on this machine. Read-only and offline.

Output:
  --format terminal|json|md|html  Output format (default: terminal)
  --output PATH                   Write the report to PATH instead of stdout
  --audit                         List every finding and add per-tool counts (terminal)

Focus (combine freely; applies to every format):
  --agents                        Only coding agents
  --developer-tools               Only developer tools
  --skills                        Only skills, grouped by tool and scope
  --plugins                       Only plugins
  --hooks                         Only hooks
  --mcp                           Only configured MCP servers
  --lsp                           Only configured LSP servers (also enables LSP scanning)

Other:
  -H, -help, --help               Show this help
  --version                       Show the version

Exit codes: 0 success, 1 incomplete scan or unwritable --output, 2 bad usage.

Examples:
  agent-inventory --audit
  agent-inventory --agents --skills
  agent-inventory --mcp --format md --output mcp.md
```

### Terminal rendering

`renderTerminal` takes `expanded` and `width` as today; the `skills` parameter is removed. It reads `report.view`:

- **No view, or only tool flags:** the usual `Agents (N)` / `Developer tools (N)` sections; a section whose category is filtered out is omitted (not shown as `- None detected`).
- **Any component flag:** one section per active component kind, in flag-table order (`Skills`, `Plugins`, `Hooks`, `MCP servers`, `LSP servers`), each listing tools then names grouped by scope (and profile for MCP). `Skills` keeps today's linked/broken/missing-manifest markers, per-tool linked counts and the closing total. A section with nothing is `- None detected`. Tool-level lines (status, `via`) are not repeated in component sections.
- A `View: agents, skills` line follows `Scope:` when a view is active.
- `Findings: N` (expanded under `--audit`) and the closing `Summary:` line are always shown, both counting the trimmed report. This changes `--skills`, which currently omits `Summary:`.
- `--audit` per-tool `Skills: N, Hooks: N` counts appear in the tool-list sections only.

### Markdown and HTML (builder's call, from review)

Which sections appear is decided once, in a shared helper in `src/render/shared.ts` (e.g. `visibleSections(report)`), used by the terminal, Markdown and HTML renderers so the rule is not copied:

- A `View: agents, skills` line under the scope line when `view` is set.
- Under a tool flag, the tool table for a filtered-out category is omitted (not printed as "None detected", which would falsely claim none exist).
- Under any component flag, Markdown and HTML show only the Components table and the Findings table; the per-category tool tables and the Comparison table are omitted.

### Behavior changes to call out (README)

- `--skills` now also narrows JSON, Markdown and HTML, and keeps the `Summary:` line.
- `--lsp` becomes an LSP-only view; it no longer adds LSP lines to the full report.

### Docs

- README: options table rewritten around Output / Focus / Other, focus rules and combination examples, the two behavior changes, exit codes unchanged.
- `docs/agents.md`: the MCP and LSP sections refer to `--mcp`/`--lsp` focused views.
- `docs/ROADMAP.md`: mark the flag-set items done for these flags and expanded help; keep `--tool`, scope flags, `--severity`, `--fail-on`, `--evidence`, `--compare`, `--list-tools` planned under the same focus model; remove the `--verbose` / LSP-detail item (decided: no `--verbose`).

### Tests

- `focusReport` unit tests: each flag alone, tool + component combination, two component flags, two tool flags, empty result, findings with and without `toolId`, a tool with zero MCP components but a `malformed-config` finding tagged `mcp` kept under `--mcp`, an untagged `ambiguous-executable` hidden under `--mcp` but shown under `--agents`, comparison recomputed, `view` sorted, no flags returns the identical object shape without `view`.
- CLI: each flag accepted; exit code is computed from the untrimmed report (test: every adapter fails plus a focus flag, still exit `1`; a single `adapter-error` stays exit `0` as today, so the exit-code contract is unchanged); `--skills --format json` has `view: ["skills"]` and only skill components; `--output` writes the focused report.
- Default invariance: JSON/Markdown/HTML/terminal output without flags is unchanged (existing tests keep passing; update only tests that pin `--skills` omitting `Summary:` or `--lsp` mixing into the full view).
- Terminal: component sections for plugins/hooks/MCP/LSP, `View:` line, omitted category section under a tool flag.
- Help: `--help`, `-help`, `-H` print identical expanded text containing every flag and the exit-code line; usage errors still print the short `usage` plus the error, exit `2`.

## Left to the builder

- Exact help text wording and column alignment.
- Internal structure of `src/view.ts` and the generic terminal component section, and how `skillSection` is folded into it.
- Test file organization.
