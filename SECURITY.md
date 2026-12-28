# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/devjusty/agent-rolecall/security/advisories/new)). Do not open a public issue for a vulnerability.

Include what you ran (command and flags), your OS and Node.js version, and the smallest set of files that reproduces the problem. Replace real secrets with placeholders.

This is a small project maintained in spare time. Reports are handled on a best-effort basis; you will get a reply in the advisory once the report has been read, and fixes are released as a new version with a note in [CHANGELOG.md](CHANGELOG.md).

## Supported versions

Only the latest published version receives security fixes.

## What agent-rolecall promises

Agent Rolecall scans your home directory and current project, so it reads files that other tools and other people wrote. It is designed to be safe to run on an untrusted project:

- It never executes discovered agent binaries, hooks, plugin scripts, or configuration scripts.
- The only programs it runs are fixed, read-only package-manager listing commands, resolved only from trusted system directories, without a shell, with time and output limits and offline settings (see [Package managers](docs/package-managers.md)).
- It does not follow symlinks, except that a symlink inside a skills folder has its name and target read as text (and any link met on the way to that target is only noticed, not followed), and so does a folder on `PATH` that is a link (for example fnm's `fnm_multishells/<id>` or nvm-windows' `NVM_SYMLINK`), with at most one further link from that target, and so do the launchers of Claude Code (`~/.local/bin/claude`), the Devin CLI (`~/.local/bin/devin`, plus the `current` link in its data folder), the Grok Build Agent CLI (`~/.local/bin/cursor-agent`) and the Grok Build CLI (`~/.grok/bin/grok`, at most one further link), and Claude Desktop's app execution alias on Windows (`claude-desktop.exe`); the target is never opened (see [Skills](docs/skills.md#symlinked-skills) and [Package managers](docs/package-managers.md#which-nodejs-holds-a-package)).
- It reads only known locations, with bounded file sizes and directory listings. Outside them it only asks whether something exists: the program an MCP server's configuration names, and the target of a known tool's launcher link. Neither is opened, and Windows network paths in MCP configuration are not looked at.
- Reports contain names, paths and counts, not configuration values. URLs, tokens, `.env` paths and command-like strings are redacted before any report is written.

A way to break any of these is a vulnerability. Examples: making agent-rolecall run a program or code from a scanned project, making it read through a symlink, reading a file outside its known locations, or getting a configuration value, token or URL from a scanned file into a report.

## Not vulnerabilities

- **Redaction is best-effort.** Reports always include your home and project paths, and file, folder and tool names can reveal local information. Review a report before sharing it. A name or path that leaks something sensitive is worth reporting as a bug, but redaction is not a guarantee.
- **Detection gaps.** A tool, skill or server that agent-rolecall misses or misattributes is an ordinary bug; please open a regular issue.
- Problems that need an attacker who can already change your package managers in trusted system directories, or your Node.js installation.
