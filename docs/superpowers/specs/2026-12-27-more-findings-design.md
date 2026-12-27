# More findings design

Status: approved 2026-12-27.

## Intent

Today's findings mostly say that a file could not be read. Agent Rolecall already knows enough to point out real problems in a setup: an MCP server that cannot start, a launcher whose program is gone, or the same thing installed twice. Report those, and say what to do about each finding.

## Goals

- Five new checks, built mainly on data the scan already collects.
- Every finding carries a suggested next step, as plain text that is never run.
- Findings are easier to read: most serious first, and repeats folded together.
- No breaking change: JSON gains one optional field, `schemaVersion` stays 1, and exit codes do not change.

## Non-goals

- Security checks (secrets in configuration, file permissions, unpinned packages, plain `http://` servers). They inspect configuration values, so they need their own design and a change to `SECURITY.md`.
- `--severity`, `--fail-on`, update checks, and running any tool's `doctor` command.
- Saying which copy of a skill or plugin wins. That differs per agent and is often undocumented.

## Approaches

1. **Checks after the scan, plus small facts from the adapters (chosen).** The three duplicate checks are functions over the merged tools. The two others need the disk or a configuration value, so they run where that is already read. Each check stays small, and works for every tool at once.
2. **Checks inside each adapter.** Rules could be more exact per tool, but the same logic would be repeated in about 30 files.
3. **A separate `doctor` command.** A clean split, but people would have to know about it, and it would need the same scan.

## Checks

| Code                  | Severity  | Raised when                                                          |
| --------------------- | --------- | -------------------------------------------------------------------- |
| `mcp-command-missing` | `warning` | A server that is on has an empty `command`, or one that is not found |
| `dead-launcher`       | `warning` | A known tool's launcher is a link and its target does not exist      |
| `duplicate-install`   | `info`    | One tool comes from two or more package managers or installers       |
| `duplicate-plugin`    | `info`    | One agent has the same plugin name on from two different sources     |
| `duplicate-skill`     | `info`    | One tool has the same skill name in two folders, as different files  |

**`mcp-command-missing`**

- An absolute path must exist and be runnable. A bare name must be on the `PATH` of the scan. The message says so, because an app started from the desktop can have a different `PATH`.
- Skipped: servers marked off, servers without a `command` key (remote ones), relative paths, values holding a variable or `~`, and Windows network paths (`\\server\share`), because looking at one would use the network.
- The finding names the server and the file. It never shows the command.

**`dead-launcher`**

- Covers the launcher names and folders each adapter already searches, and the catalog's executables.
- It never makes a tool appear as found. For a tool shown as `config only`, it is a sign that the program was removed and its files stayed behind.

**`duplicate-install`**

- Compares install sources. Two launchers that lead to the same program are not duplicates, and neither is one npm package in several Node.js versions.
- The message names the sources, says when their versions differ, and gives the launcher that comes first on `PATH`.

**`duplicate-plugin`**

- Compares the name before `@`. The same entry in user and project settings is one plugin. Plugins marked off do not count.

**`duplicate-skill`**

- One finding per tool, naming the skills. Two links to the same file are one skill. A project skill that overrides a user skill is often intended, hence `info`.

## Left out: leftover configuration

A check for "configuration remains but the tool is gone" was considered. `config only` already shows it, and the scan cannot prove an app is gone, because it looks for most apps only through package managers and launchers. `dead-launcher` covers the case where there is proof.

## Suggestions

- `Finding` gains an optional `suggestion`: one or two plain sentences, chosen by `code` in one table (`src/suggestions.ts`). Existing codes get one too.
- No text from a scanned file goes into a suggestion, and it holds no command line, which `sanitizeReport` would redact.
- A test checks that every finding code has a suggestion and that it survives `sanitizeReport`.

## Display

- Terminal (`--audit`), Markdown and HTML list errors first, then warnings, then info, and by tool within each.
- In the terminal, findings with the same tool, code and message become one entry with its paths below, and the suggestion is printed once. The count in the summary stays the number of findings.
- The JSON order does not change.

```text
Findings: 4
  warning  Devin Desktop (formerly Windsurf): Launcher link points to a program that no longer exists (2)
             ~/.codeium/windsurf/bin/surf
             ~/.codeium/windsurf/bin/windsurf
             Fix: Remove the link, or install the tool again.
  info     Fallow: Installed with npm and pnpm; this launcher comes first on PATH (~/Library/pnpm/bin/fallow)
             Fix: Keep one and uninstall the other, so updates reach the copy you use.
  info     Claude Code: Plugin "superpowers" is on more than once: superpowers, superpowers@claude-plugins-official
             Fix: Turn one of them off if you do not need both.
```

## Safety

- The scan still runs nothing and shows no configuration value.
- New: it checks whether the program named by an MCP server, or by a launcher link, exists. Only its presence is checked; the file is never opened. `SECURITY.md` and the safety rules in `AGENTS.md` will say so.
- Dead links are found by a new read-only method in `src/fs.ts`.

## Testing

- Each check gets tests for when it fires and for each skipped case above, on made-up homes.
- Renderer tests cover order, folding and suggestions in all three formats, and that JSON order is unchanged.
- A final run on a real Mac confirms the known cases: two dead Windsurf launchers, Fallow from npm and pnpm, and the `superpowers` plugin from two sources.

## Documentation

README (findings and JSON field), `docs/mcp.md`, `docs/skills.md`, `docs/package-managers.md`, `SECURITY.md`, `AGENTS.md`, `CHANGELOG.md`, and the roadmap's duplicate-detection and grouped-findings items.
