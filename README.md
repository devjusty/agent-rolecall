# Agent Inventory

Read-only, offline inventory of local coding agents and curated developer tools. Requires Node.js 22+.

```sh
npx agent-inventory
npx agent-inventory --format json --output inventory.json
npx agent-inventory --format md --output inventory.md
npx agent-inventory --format html --output inventory.html
```

For local development, run `npm install && npm run build`, then `node bin/agent-inventory.mjs --help`. A local install exposes the `agent-inventory` binary. The default format is a terminal overview; `--audit` expands terminal findings. JSON, Markdown, and HTML always contain findings. `--version` and `--help` do not scan.

The scan inspects the current user's home and the **current working directory**, not sibling projects. Supported agent identities are Claude Code, OpenCode, Codex, Cursor, Windsurf, Devin, Grok Build, and Cline. Generic unclaimed agent skills are marked inferred. The curated developer-tool catalog initially includes Herdr and Agent Browser. Homebrew, npm, and pnpm installed-package metadata can supplement direct PATH evidence; unknown packages are omitted. This is not exhaustive application or package inventory, and configuration-only evidence is labeled a footprint, not an installation.

No discovered hooks, plugins, or agent executables are run. The only subprocesses are bounded, read-only package-manager list queries from fixed system installation directories, isolated from the project directory and configured offline. If a manager cannot be safely resolved, its package-source inventory is unavailable; direct PATH evidence remains. On Windows, package-manager probes are currently skipped because common command shims require shell execution; filesystem and PATH-based discovery still work. Config values are not copied to the report, and sensitive names/paths are redacted. Unreadable or malformed input becomes a finding while other detectors continue. Do not treat the output as a secret store; review a report before sharing it.

The normalized JSON contract has `schemaVersion: 1` with `tools`, provenance-bearing `evidence`, `components`, `findings`, and a presence/capability/finding-count `comparison`. HTML is self-contained and opens locally. `--output` writes only the named file; without it, output goes to stdout.
