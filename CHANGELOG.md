# Changelog

All notable changes to agent-rolecall are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). Before 1.0.0, a breaking change (a removed or renamed flag, a changed exit code, a removed or redefined JSON field) comes in a minor version; patch versions may add detections, add JSON fields and change the terminal layout.

## [Unreleased]

### Added

- **Caveman:** the npm/pnpm package `@caveman-ai/cli` and `caveman` executable are now detected as a developer tool.
- **Fabric:** the Homebrew formula `fabric-ai` and `fabric` / `fabric-ai` executables are now detected as a developer tool.
- **Promptfoo:** the Homebrew formula and npm/pnpm package `promptfoo`, plus the `promptfoo` executable, are now detected as a developer tool.

## [0.1.3] - 2026-12-28

### Added

- **Node.js in `--audit`:** the full terminal report now shows which Node.js runs the scan and the version manager it comes from, then every version that nvm, fnm, mise, asdf, nodenv, nvm-windows, Vite+ and Volta keep, with the known tools npm put in each, and whether the manager itself was found. JSON always has this in a new `node` field; `schemaVersion` does not change.
- **Leftover Node.js versions:** a new finding, `leftover-node-versions`, names versions still on disk when the version manager that installed them was not found.
- **Vite+:** npm packages in the Node.js versions it manages are now found.

### Changed

- **`package-not-on-path`** names the Node.js version running the scan, and its suggested fix also mentions removing the old copy.
- **Windows:** paths in the home folder are now shortened to `~` in the terminal, as on macOS and Linux.
- **README:** scan scope now includes parent folders up to the repository root for tools that look upward; disk-read package sources, symlink exceptions, footprint-only agents, and which formats print full home paths match the scanner.

### Fixed

- **Claude Desktop on Windows** is now reported as installed, with its version (`via msix`), instead of as a footprint only. Its MCP servers are read from the folder the app uses now (`%LOCALAPPDATA%\Claude-Data`), or from its package's folder for earlier versions; files left in an older place are no longer listed.
- **Warp on Windows** is now reported as installed when its app is in `%LOCALAPPDATA%\Programs\Warp` or `%ProgramFiles%\Warp`, instead of as a footprint only.
- **OpenCode Desktop on Windows** is now reported as installed where its V2 installer (`%LOCALAPPDATA%\Programs\OpenCode\opencode-desktop.exe`) and V1 installer (`%LOCALAPPDATA%\OpenCode`) put it.
- **Node.js installs:** a Vite+ data folder named twice (for example `VP_DATA_DIR` set to the default) is scanned once, and when two version-manager roots hold the same version, only the one the running Node.js sits in is marked as running this scan.
- **Leftover npm copies:** when a tool's launcher is found and its only npm packages are in Node.js versions that are not on `PATH`, their version is no longer shown as the tool's, and the terminal shows the launcher instead of `npm`. A new finding, `extra-package-copy`, names the leftover copy. A launcher that is a link into that Node.js install is that install's own, so it is not reported as an extra copy and the package's version is kept. The JSON `node` object of such a package gains `linked: true`.
- **npm on Windows:** the "not probed" finding no longer appears when npm's global folder (`%APPDATA%\npm`) was read. When it does appear, it gives the real reason: no package manager is run on Windows.
- **Skill links into the project's own `node_modules`** are now checked and shown as linked, or as broken when the package version is gone, instead of being flagged as outside known skill directories.
- **Antigravity:** an empty legacy `~/.gemini/antigravity/mcp_config.json` is ignored once `~/.gemini/config/mcp_config.json` is in use.

## [0.1.2] - 2026-12-27

### Added

- **Warp:** the Warp app, Warp Agent CLI and Oz CLI are now detected as one entry, with Warp's MCP servers, skills and `WARP.md` rules, including the Agent CLI's own settings and MCP servers. Warp is both an agent and a developer tool, so `--agents` and `--developer-tools` both include it; a full report lists it once, under agents.
- **`alsoCategory` in JSON:** a tool that belongs to both categories carries this optional field: Warp, Grok Build (formerly Cursor) and Devin Desktop (formerly Windsurf). `schemaVersion` does not change.
- **Codex hooks:** hook events are now listed from `hooks.json` and the `[hooks]` table of `config.toml` in `~/.codex` (or `CODEX_HOME`), project `.codex/` and the admin folder. Only events Codex supports are listed; commands are never shown.
- **Codex plugins:** plugins set in Codex's `config.toml` are now listed by name.
- **Turned-off items in Codex:** plugins, MCP servers and skills that Codex's `config.toml` turns off are marked `(off)`. In JSON their component has `disabled: true`; `schemaVersion` does not change.
- **Codex instructions and rules:** `AGENTS.md`, `AGENTS.override.md` and `rules/*.rules` files are now listed by name; their contents are never read.
- **Claude Desktop** is now detected as its own entry, with the MCP servers in its `claude_desktop_config.json`.
- **Claude Code installs:** the native installer's version is now shown (`via native-installer`), and the Homebrew casks `claude-code` and `claude-code@latest` and the dpkg/rpm package `claude-code` are recognized.
- **Turned-off items in Claude Code:** plugins, skills, MCP servers and hooks that its settings turn off are marked `(off)`, with `disabled: true` in JSON. Turned-off plugins were left out before.
- **Claude Code instructions, rules and admin folder:** `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md` (when Claude Code reads it) and `.claude/rules/*.md` are now listed by name, and the settings, MCP servers, skills and instructions an administrator installs are read.
- **OpenCode Desktop** is now detected as its own entry: its app on macOS, Windows and Linux, its Homebrew cask, and its data folder.
- **OpenCode V2:** the npm/pnpm package `@opencode/cli`, the Homebrew formula `opencode-v2`, the `opencode2` command and the install script's `~/.opencode/bin` folder are now recognized.
- **OpenCode configuration:** `OPENCODE_CONFIG_DIR`, `OPENCODE_CONFIG` and `XDG_CONFIG_HOME` are now followed, the admin folder and the `skill/` folder are read, and `AGENTS.md` is listed by name.
- **Turned-off MCP servers in OpenCode** are marked `(off)`, with `disabled: true` in JSON.
- **Grok Build installs:** the Homebrew casks `grok-build` and `cursor-cli` and the npm/pnpm package `@xai-official/grok` are now recognized, and the versions of xAI's and Cursor's own installers are shown (`via native-installer`).
- **Turned-off items in Grok Build:** MCP servers, skills and plugins the Grok Build CLI's configuration turns off, and MCP servers turned off with `cursor-agent mcp disable`, are marked `(off)`, with `disabled: true` in JSON.
- **Grok Build rules, instructions and admin files:** `AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `~/.cursor/rules` and `.grok/rules` are now listed by name, and the administrator's hooks and Grok configuration are read.
- **Devin installs:** the version of the Devin CLI's own installer is now shown (`via native-installer`), its `devin` command is found in `~/.local/bin` when that folder is not on `PATH`, and the dpkg/rpm package `devin-desktop` is recognized.
- **Devin hooks, instructions and admin file:** hook events are now listed from Devin's `config.json`, `config.local.json` and `hooks.v1.json`; `AGENTS.md`, `AGENTS.local.md`, `AGENT.md` and `.windsurf/global_rules.md` are listed by name; and the administrator's `system.json` is listed.
- **Turned-off MCP servers in Devin, Crush, Kiro, Cline, Goose, Gemini CLI and Antigravity** are marked `(off)`, with `disabled: true` in JSON.
- **More findings:** an MCP server that is on but whose program is missing (`mcp-command-missing`), a launcher link whose program is gone (`dead-launcher`), a tool installed by two package managers (`duplicate-install`), and the same plugin or skill twice in one tool (`duplicate-plugin`, `duplicate-skill`).
- **Suggested fixes:** every finding now says what you can do about it, in every format (JSON: `suggestion`). agent-rolecall never carries it out. `schemaVersion` does not change.
- **Claude Code synced plugins:** plugins synced from a claude.ai account (`~/.claude/plugins/synced/`, or under `CLAUDE_CONFIG_DIR`) are now listed by the name in their manifest.
- **Impeccable** ([pbakaus/impeccable](https://github.com/pbakaus/impeccable)) is now a recognized developer tool: its `impeccable` command, npm/pnpm package, `~/.impeccable` folder (or `IMPECCABLE_HOME`), project `.impeccable/config.json`, and its skill in the user and project skills folders its installer writes to, or Codex's and GitHub Copilot's own.
- **React Doctor** ([millionco/react-doctor](https://github.com/millionco/react-doctor)) is now a recognized developer tool: its `react-doctor` command, npm/pnpm package, project `doctor.config.*` (or `react-doctor.config.json`), and its skill in the user and project skills folders.

### Changed

- **Devin CLI:** project `.devin/` configuration, hooks and `agents/` no longer make it appear on their own, because Devin Desktop reads them too. Each product lists them once its own files or launcher show it.
- **Grok Build (formerly Cursor) and Devin Desktop (formerly Windsurf)** are editors with a built-in agent, so `--developer-tools` now includes them too. A full report still lists and counts them once, under agents.
- **Findings in the terminal, Markdown and HTML** are now listed most serious first, and the terminal folds findings that differ only in their path into one entry. The order in the JSON report does not change.

### Fixed

- Codex project files (`.codex/`) and shared `.agents/skills` folders are now found at each level up to the repository root when the command runs from a subfolder.
- Grok Build project files (`.cursor/`, `.grok/`) are now found when the command runs from a subfolder. The Grok Build Agent CLI's project MCP servers come only from the repository root, as in the tool itself.
- Devin Desktop now lists the Devin CLI's user configuration, skills, rules and hooks, which its new local agent reads, and the Devin CLI lists the project's `.windsurf/` files and `.codeium/skills`, which it imports.
- Devin project files (`.devin/`, `.windsurf/`) are now found at each level up to the repository root when the command runs from a subfolder.
- Files in Devin's rules folders that Devin ignores (anything but `.md`) are no longer listed.
- Grok Build CLI hooks are now listed by event instead of by file name, also from its `config.toml`.
- Files in `.cursor/rules` that the Grok Build app ignores (anything but `.mdc`) are no longer listed.
- The `cursor-agent` link that the unified Grok Build installer adds is no longer reported as the Grok Build Agent CLI.
- The Grok Build Agent CLI's configuration is now found in `$XDG_CONFIG_HOME/cursor`.
- With `--lsp`, an OpenCode server that a closer configuration file turns off is no longer listed.
- Claude Code project files are now found when the command runs from a subfolder, by Claude Code's own rule for each file, also with `--lsp`.
- OpenCode MCP servers written in the V1 form (directly under `mcp`) are now listed.
- An OpenCode plugin entry that removes a plugin (`-name`) is no longer listed as a plugin.
- OpenCode project files are now found at each level up to the repository root when the command runs from a subfolder, also with `--lsp`.
- Project config for CodeRabbit, Fallow, Impeccable and React Doctor is now found when the command runs from a subfolder of the repository, by each tool's own lookup rules. Impeccable's `.impeccable/config.local.json` now counts too.
- In a repository subfolder, a skill linked into the `.agents/skills` folder at a higher level of the same repository is now checked instead of being marked as an unverified link.
- The summary line no longer counts `Unattributed agent resources` (shared skill folders) as an agent. The JSON report is unchanged.
- `pnpm not probed` is no longer reported when pnpm's global folder was read from disk but holds no known tool. When that folder is missing, unreadable or in an unknown layout, the finding stays and now says its global packages could not be read from disk.
- Findings about unreadable or invalid npm and pnpm global packages read from disk now show their message instead of `[REDACTED]`.
- Stray files in pnpm's global folder no longer raise a finding.

## [0.1.1] - 2026-12-23

### Added

- **Which Node.js holds an npm package:** npm package evidence in the JSON report carries a new `node` field: `{ manager: "system" | "nvm" | "fnm" | "mise" | "asdf" | "nodenv" | "nvm-windows", version?, active? }`. `system` is the npm found by the package-manager probe; `nvm`/`fnm`/`mise`/`asdf`/`nodenv`/`nvm-windows` name the version folder. `active` says whether that Node.js install's global bin folder is on `PATH` (a `PATH` folder that is a link, such as an fnm shell's `fnm_multishells/<id>`, has its target read as text to decide this), and is absent when `PATH` is empty. Adding the field does not change `schemaVersion`.
- **mise's own Node.js:** packages installed with `npm install -g` into a mise Node.js version (`<mise installs>/node/<version>`) are now detected and reported `via npm`. When only mise's shims folder is on `PATH`, `active` is left out.
- **asdf's Node.js:** packages installed with `npm install -g` into an asdf Node.js version (`${ASDF_DATA_DIR:-~/.asdf}/installs/nodejs/<version>`) are now detected and reported `via npm`. asdf runs them through its shims, so `active` is left out when its shims folder is on `PATH`.
- **nodenv's Node.js:** the same for nodenv versions (`${NODENV_ROOT:-~/.nodenv}/versions/<version>`), also run through shims.
- **npm globals on Windows:** packages in `%APPDATA%\npm\node_modules` (the prefix the Node.js installer sets) are now read from disk and reported `via npm`, with `node.manager` `system`. No package manager is probed on Windows, so before this they were found only through a launcher on `PATH`.
- **pnpm globals on Windows:** pnpm's default Windows home `%LOCALAPPDATA%\pnpm` (or `~/.pnpm`) is now read; before, only an explicit `PNPM_HOME` worked there.
- **fnm on Windows:** fnm's Windows base folder `%APPDATA%\fnm` is now read, and globals are read from `installation\node_modules` (no `lib` folder on Windows); before, fnm Node.js versions on Windows were never found.
- **nvm-windows:** Node.js versions from nvm-windows v1 (`%NVM_HOME%\v<version>`) and v2 (default `%LOCALAPPDATA%\Author Software\nvm\installs\v<version>`) are now read, with globals in each version's `node_modules`. A custom v1 root in `settings.txt` or v2 root in the registry is not followed.
- `--audit` terminal output expands `npm` into those installs, e.g. `npm (system, nvm v24.18.0 on PATH, fnm v20.11.0)`.
- **`package-not-on-path` finding** (`info`): a tool is installed with npm only in nvm/fnm/mise/asdf/nodenv/nvm-windows Node.js versions whose global bin folder is not on `PATH`, and no launcher for it was found on `PATH`. The message names those versions.

### Changed

- **Terminal layout:** each tool is one aligned line with where it comes from (package managers or launcher), or `config only`; installed tools come first, then by name. Plugins, MCP and LSP servers follow as labelled rows (`Plugins`, `MCP`, `LSP`), MCP and LSP with one line per scope. The header reads `Agent Rolecall: ~ + <current directory>`, section headers count installed and config-only tools, and shared skill folders move to an `Unattributed` section. The `installed; footprint: ...` text moves to an `--audit` `Evidence` line, and `Skills: N, Hooks: N` becomes a `Counts` line. Plugin names drop their `@marketplace` or `@version` suffix outside `--audit`. Without `--audit`, findings are summarised in the closing line with a hint to run `--audit`; with it, they are listed by severity and tool name. Focused views (`--skills`, `--mcp`, ...) no longer print a separate `Findings: N` line; the count is in the summary line. JSON, Markdown and HTML are unchanged.
- **Colour:** on an interactive terminal, installed tools are marked `✓` and config-only ones `○`, with colour for severities and secondary text. `NO_COLOR` or `TERM=dumb` turn it off; pipes and `--output` files stay plain.

## [0.1.0] - 2026-12-22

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
- **Custom and machine-wide locations:** an absolute `CLAUDE_CONFIG_DIR` (Claude Code, and the ECC and GSD Core files kept there), `OMO_HOME`, XDG folders where a tool honors them, and Codex's admin folder `/etc/codex` (`%ProgramData%\OpenAI\Codex` on Windows).
- A `Roll call: checking who's here in ~ and <current directory>...` line on stderr while the scan runs, shown only when stderr is a terminal and erased before the report prints.
- **Exit codes:** `0` success, `1` incomplete scan or unwritable `--output`, `2` bad usage.

### Security

- Never executes discovered agent code; does not follow symlinks; reads only known locations with bounded file sizes and listings; redacts URLs, tokens, `.env` paths and command-like strings from reports. See [SECURITY.md](SECURITY.md).

[Unreleased]: https://github.com/devjusty/agent-rolecall/compare/v0.1.3...HEAD
[0.1.3]: https://github.com/devjusty/agent-rolecall/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/devjusty/agent-rolecall/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/devjusty/agent-rolecall/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/devjusty/agent-rolecall/releases/tag/v0.1.0
