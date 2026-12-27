# More Findings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Five new findings, a suggested fix on every finding, and an easier-to-read findings list.

**Spec:** [2026-12-27-more-findings-design.md](../specs/2026-12-27-more-findings-design.md)

**Global constraints:** `schemaVersion` stays 1; exit codes and JSON order do not change; all disk access goes through `ctx.fs`; no MCP command appears in a report; every task starts with failing tests.

## Task 1: Dead launchers

- `ReadonlyFs.deadLinks(name, context): Promise<string[]>` in `src/fs.ts`: the candidates `findOnPath` would try that are links to nothing.
- `scanExecutables()` (`src/adapters/shared.ts`) and `genericAdapter` raise `dead-launcher` through one helper. Exact paths in `skipExecutables` are left out. No evidence is added.
- Tests: `test/fs.test.ts` (dead, live, plain file, absent), `test/adapters.test.ts` (folder off `PATH`, developer tool on `PATH`, tool stays not found, skipped path).

## Task 2: MCP commands

- `Sink.commands?: { server: Component; command: string }[]`, filled by `addMcpServers()`. The command is `command` or Goose's `cmd`; for a list, its first item. A server that also has a URL is left out.
- `checkMcpCommands(id, context, sink)` in `src/adapters/mcp-commands.ts`, called after `applyOffSettings()` and by the VS Code adapter.
- Tests: fires for empty, missing absolute path and name not on `PATH`; silent for off, remote, relative, variable, `~`, network path, a whole command line in one string, and found programs; the command never appears in the report.

## Task 3: Duplicates

- `src/duplicates.ts`: `duplicateFindings(tool, { versions, pathDirs }): AdapterFinding[]`, called from `audit()`.
- Versions count as different by their leading number, so package revisions such as `1.2.3_1` do not count.
- Tests in `test/duplicates.test.ts`: each check fires, and each exception in the spec does not.

## Task 4: Suggestions

- `src/suggestions.ts`: `suggestions: Record<string, string>`, applied in `scan()` as `Finding.suggestion`.
- Test: the keys equal the codes emitted in `src/`, and each text survives `sanitizeReport()`.

## Task 5: Display

- `orderedFindings()` in `src/render/shared.ts`, used by the terminal, Markdown and HTML renderers. The terminal folds findings with the same tool, code and message.
- Tests in `test/render.test.ts`: order, folding, `Fix:` lines and columns, unchanged JSON order.

## Task 6: Documents and final check

- Documents listed in the spec; full tests, lint and fallow; a run on a real Mac; then an independent review of the branch.

## Review focus

- A program that exists but is reported missing (links, Windows extensions, a `PATH` that is not set).
- Any path that reaches a network location or prints a configuration value.
- Noise: many findings from one shared file or many skills.
