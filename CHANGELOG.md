# Changelog

All notable changes to rolecall are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). Before 1.0.0, minor versions may change the CLI, the report format, or detection results.

## [Unreleased]

### Added

- Agent Browser: a footprint from `~/.agent-browser/` or a project `agent-browser.json`.
- Herdr: a footprint from its config folder (`~/.config/herdr`, `$XDG_CONFIG_HOME/herdr`, `%APPDATA%\herdr`) or state folder (`~/.local/state/herdr`, `$XDG_STATE_HOME/herdr`, `%LOCALAPPDATA%\herdr`).
- CodeRabbit CLI as a developer tool: the `coderabbit` executable, Homebrew cask `coderabbit`, and the `~/.coderabbit` folder (presence only) or repository `.coderabbit.yaml`, `.coderabbit.yml`, `.coderabbit.config.ts` and `.coderabbit/`.
- A `Roll call: checking who's here in ~ and <current directory>...` line on stderr while the scan runs, shown only when stderr is a terminal and erased before the report prints.
- GitHub Copilot in VS Code as its own agent entry (`vscode-copilot`); repository `.github/copilot-instructions.md`, `.github/instructions/` and `.github/skills/` are listed under it and the Copilot CLI.

### Fixed

- The scanning status line shows control characters in folder names as `?`, so it stays on one line.
- Herdr on Windows: the profile's `AppData` folders are checked when `APPDATA` or `LOCALAPPDATA` is unset.
- OmO: a native binary's `binary-runtime/` folder in its omo home is evidence.
- Ollama: the `ollama-binary` cask and the macOS and Windows app folders are recognized. LM Studio: its desktop app data folders are recognized.
- Beads: the `beads` command and the user-level `~/.beads/`, `bd/config.yaml` and `beads/trusted-endpoints.json` files are recognized.
- 9Router: its Windows data folder `%APPDATA%\9router` is checked.
- ECC: install state is found for every agent it installs into (Codex, Grok, Antigravity, OpenCode, Qwen, Cursor, Copilot and others), not only Claude Code; its other commands are recognized.
- Oh My OpenAgent (OmO): the standalone `omo` binary and npm `omo-ai` launcher are recognized, `OMO_HOME` is followed, and project `.omo/omo.json[c]` is found in any folder up to the home folder.
- GSD Core: its install manifest is looked for in every runtime folder it supports (18, from its capability registry) and their absolute override variables; `gsd-mcp-server` and `gsd_run` are recognized.
- Headroom Desktop: its Windows data folder `%LOCALAPPDATA%\Headroom` is checked.
- Codex: the admin folder `/etc/codex` (`%ProgramData%\OpenAI\Codex` on Windows) is read for system config, requirements and skills.
- Claude Code: an absolute `CLAUDE_CONFIG_DIR` is honored for user settings, skills, plugins and `.claude.json`, and for the ECC and GSD Core files kept there.

## [0.1.0] - Unreleased

First public release: a read-only, offline scanner that inventories the coding agents and selected developer tools on your machine, and the configuration, skills, hooks, plugins and MCP servers they leave in your home directory and current project.

### Added

- **Coding agents:** Claude Code, OpenCode, Codex, Grok Build (formerly Cursor), Grok Build Agent CLI (formerly Cursor CLI), Devin Desktop (formerly Windsurf), Devin CLI, Grok Build CLI, Cline, fx, Crush, Gemini CLI, Antigravity app (2.0, or IDE before 2.0), Antigravity IDE, Antigravity CLI, GitHub Copilot CLI, GitHub Copilot in VS Code, Goose, Amp and Kiro, each reported as `installed` (executable or package found) and/or `footprint` (configuration or resources found), with the evidence behind it. See [docs/agents.md](docs/agents.md).
- **Developer tools:** 9Router, Agent Browser, Archon, Beads, CodeRabbit CLI, ECC, Fallow, GSD Core, Headroom, Headroom Desktop, Herdr, LM Studio, Oh My OpenAgent (OmO), Ollama, and Visual Studio Code (and Insiders). See [docs/developer-tools.md](docs/developer-tools.md).
- **Package-manager evidence** from Homebrew, npm, pnpm, and on Linux dpkg and rpm (fixed read-only queries from trusted system directories only), plus nvm, fnm, pnpm global homes, Volta and mise read from disk. See [docs/package-managers.md](docs/package-managers.md).
- **Skills** per agent, including container folders and symlinked skills; shared skill roots (`~/.agents/skills` and friends) are reported once, unattributed. See [docs/skills.md](docs/skills.md).
- **MCP servers:** configured server names per client, scope and VS Code profile, never commands, URLs or environment values. See [docs/mcp.md](docs/mcp.md).
- **LSP servers** (opt-in `--lsp`): configured language-server names, including Claude Code plugin servers. See [docs/lsp.md](docs/lsp.md).
- Hooks and plugins declared in agent configuration (names only).
- **Output formats:** terminal (default), JSON (`schemaVersion: 1`), Markdown and self-contained HTML, via `--format` and `--output`.
- **`--audit`:** findings expanded beneath the terminal overview, with per-tool skill and hook counts.
- **Focus flags** `--agents`, `--developer-tools`, `--skills`, `--plugins`, `--hooks`, `--mcp`, `--lsp`, combinable, in every format.
- **Findings** for unreadable or malformed configuration, missing skill references, skill links outside known skill folders (naming the owning package for links into `node_modules`), unavailable package sources (with the cause when a probe times out or its output is too large), and detector failures.
- A problem in a file several tools read is reported once, listing every affected tool (`toolIds`).
- **Exit codes:** `0` success, `1` incomplete scan or unwritable `--output`, `2` bad usage.

### Security

- Never executes discovered agent code; does not follow symlinks; reads only known locations with bounded file sizes and listings; redacts URLs, tokens, `.env` paths and command-like strings from reports. See [SECURITY.md](SECURITY.md).

[Unreleased]: https://github.com/devjusty/rolecall/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/devjusty/rolecall/releases/tag/v0.1.0
