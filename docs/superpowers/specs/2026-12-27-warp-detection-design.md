# Warp detection design

Status: approved 2026-12-27.

## Intent

Detect Warp. It is both a terminal (developer tool) and a coding agent, so the report should present it as both.

## Goals

- One `warp` entry covering the Warp app, the Warp Agent CLI (`warp`) and the Oz CLI (`oz`), Stable and Preview.
- `--agents` and `--developer-tools` both include it.
- No breaking change: the JSON report gains one optional field, and `schemaVersion` stays 1.

## Non-goals

- Looking in `/Applications`. A Warp app installed outside a known package manager is reported as a footprint, not as installed.
- Warp Drive, cloud agents, and MCP servers configured only in the app's settings or database.
- Retagging other tools, such as Grok Build or Devin Desktop.

## Approaches

1. **One entry with a second category (chosen).** Accurate, and both filters find it. Costs small changes to the filter, summary and renderers.
2. **Two entries, terminal and agent.** Matches the VS Code and Copilot split and needs no report change. The agent is built into the app, though, so an app-only install would list just the terminal.
3. **One entry, agent only.** Least work, but `--developer-tools` would never show Warp.

## Second category

- `Tool` and `CatalogEntry` gain an optional `alsoCategory`, with the same values as `category`. Warp has `category: "agent"` and `alsoCategory: "developer-tool"`.
- `scan()` sets the field from the catalog after merging, so adapters and package sources need no changes.
- `focusReport()` keeps a tool when either category is selected. The catalog fallback for findings about unlisted tools follows the same rule.
- Each report lists and counts a tool once: under its main category, or under the second one when the view selects only that. One shared helper decides this for the terminal, Markdown and HTML renderers and the summary line.
- The tool's row carries a note: "also a developer tool" under Agents, "also an agent" under Developer tools.

```text
Agents: 1 installed, 1 config only
  ✓ Claude Code  ~/.local/bin/claude
  ○ Warp         config only (also a developer tool)
```

## What is detected

| Evidence                                       | Locations                                                                                                                                                            |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Homebrew casks                                 | `warp`, `warp@preview`, `warp-agent-cli`, `oz`, `oz@preview`                                                                                                         |
| dpkg and rpm                                   | `warp-terminal`, `oz-stable`, `oz-preview`                                                                                                                           |
| Launchers on `PATH`                            | `warp-terminal`, `oz-preview`                                                                                                                                        |
| Launcher in one folder only                    | `warp` in `~/.local/bin` (`%LOCALAPPDATA%\Warp\bin` on Windows)                                                                                                      |
| Settings                                       | `settings.toml` in `~/.warp` and `~/.warp-preview` (macOS), `$XDG_CONFIG_HOME/warp-terminal[-preview]` (Linux), `%LOCALAPPDATA%\warp\Warp[Preview]\config` (Windows) |
| Agent CLI install folder                       | `~/.warp/tui` (`%LOCALAPPDATA%\Warp\tui` on Windows), presence only                                                                                                  |
| MCP servers                                    | `~/.warp/.mcp.json` and `.warp/.mcp.json` at the repository root                                                                                                     |
| Skills                                         | `~/.warp/skills` and project `.warp/skills`                                                                                                                          |
| Rules                                          | Project `WARP.md`                                                                                                                                                    |
| Shared, read only once Warp is otherwise found | `.mcp.json` and `.agents/.mcp.json` at the repository root; project `AGENTS.md`; `~/.agents/AGENTS.md`                                                               |

Project skills and rules are looked up at each level from the current directory to the repository root. Warp reads
project MCP files only at the repository root, so this does too.

Warp's MCP files can keep servers under `mcpServers`, `mcp_servers`, `servers` or `mcp.servers`, or as a flat map of
server names. All five are read for Warp's own files. In a flat map, only entries with a `command` or `url` count.

## Calls made here

- **A bare `oz` or `warp` on `PATH` is not evidence.** Both names are generic, and other tools have shipped an `oz` command. An Oz CLI installed by direct download, or from the app's "install command" action, is therefore not listed as a launcher.
- **Other agents' own MCP files are not credited to Warp.** Warp can read `~/.claude.json`, `~/.agents/.mcp.json` and
  Codex's `config.toml`, but starts the global servers only when a setting is turned on.
- **Other agents' skill folders are not credited to Warp,** matching how shared skills are handled today.

## Sources

- Warp docs: file locations, settings, MCP, skills, rules, installation, Warp Agent CLI and Oz CLI pages.
- Warp's public source: the `add-mcp-server` skill (accepted MCP keys) and the `agent-hooks` research spec (where MCP files are read).
- Homebrew cask definitions and Warp's apt package index (`warp-terminal`, `oz-stable`).
- `oz-preview` as a Linux package comes from the docs only. No Linux package name for the Preview app is documented, so it is left out.
- Warp's language servers are built in and cannot be configured, and no hook or plugin file is documented, so neither is read.

## Tests and docs

- Tests cover each evidence type, shared files alone creating no entry, a stray `oz` or `warp` on `PATH`, both filters alone and together, a single count in the summary, and all four output formats.
- Update `README.md`, `CHANGELOG.md`, `docs/agents.md`, `docs/mcp.md`, `docs/skills.md`, `docs/lsp.md`, `docs/development/ROADMAP.md` and `AGENTS.md`.
