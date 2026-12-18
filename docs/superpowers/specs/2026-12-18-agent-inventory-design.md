# Agent Inventory CLI MVP Design

## Intent

Build a standalone CLI that discovers agentic coding tools and a curated set
of other developer tools installed on one machine, and audits locally available
configuration. The tool should make it easy to answer what is installed,
where it came from, what agent capabilities are configured, and where
configuration is missing, malformed, duplicated, or conflicting.

The initial users are developers who work with several agentic coding tools and
need a reliable local inventory rather than a hosted registry.

## Goals

- Detect the major local agent ecosystems:
  Claude Code, OpenCode, Codex, Cursor, Grok, Windsurf, Devin, and Cline.
  Grok and Devin are separate product identities, not inferred integrations
  of Cursor or Windsurf.
- Detect useful unknown tools through a generic fallback detector.
- Discover curated developer tools installed via Homebrew, npm, and pnpm,
  including Herdr (`herdrdev/herdr`) and Agent Browser
  (`vercel-labs/agent-browser`), without listing every installed package.
- Keep package-source discovery separate from tool classification so more
  package managers and recognized tools can be added without rewriting
  ecosystem adapters.
- Inventory tool identity, version, installation source, configuration files,
  skills, hooks, and plugins where the ecosystem exposes them locally; ordinary
  developer tools may have only installation metadata.
- Audit configuration and report actionable findings with severity and source
  locations.
- Compare the discovered configurations of different agents/tools on the same
  machine.
- Support invocation through `npx` and local installation.
- Emit normalized JSON, Markdown, and a self-contained local HTML report.

## Non-goals

- Scanning multiple project directories.
- Comparing historical snapshots.
- A hosted registry, account system, or synchronization service.
- A full shareable catalog product.
- Automatically modifying, installing, or removing tools or configuration.
- Guaranteeing exhaustive discovery of every third-party agent tool.
- A general inventory of all installed packages or applications.
- Auditing arbitrary developer-tool configuration without a dedicated adapter.

## Anti-goals

- Do not silently execute untrusted code found in plugins, hooks, or configs.
- Do not expose secrets from configuration files in reports.
- Do not make uncertain ownership or configuration interpretations look
  definitive.
- Do not require network access for the local inventory and audit.

## Chosen approach

Use an adapter-based inventory engine with a generic fallback detector and
separate package-source adapters backed by a small curated tool catalog.

```text
core scanner
  ├─ Homebrew / npm / pnpm package-source adapters
  ├─ curated developer-tool catalog
  ├─ Claude Code adapter
  ├─ OpenCode adapter
  ├─ Codex adapter
  ├─ Cursor adapter / Grok adapter
  ├─ Windsurf adapter / Devin adapter
  ├─ Cline adapter
  └─ generic fallback detector
```

Each adapter discovers its ecosystem's local evidence and maps it into a shared
schema. Output renderers consume only that normalized schema, so JSON, Markdown, and HTML
remain consistent. The adapter boundary also gives future tools and a possible
future hosted registry a stable extension point without making the MVP depend
on either.

Package-source adapters report installed packages and their provenance; the
catalog classifies only recognized developer tools and maps known package IDs
to product IDs. Ecosystem adapters add configuration and component evidence
to the matching product where possible. Unknown packages are omitted from the
curated report, and unverifiable associations remain separate rather than
being silently merged. Herdr and Agent Browser are required initial catalog
entries. Both have documented Homebrew formulae and `herdr` / `agent-browser`
executables; Agent Browser also has a documented `agent-browser` npm package.
PATH evidence must not depend on one package manager being installed.

The convention-first scanner was rejected because ownership and audit findings
would be ambiguous. External detector plugins were rejected for the MVP because
plugin loading and versioning would add complexity before the core workflow is
validated.

For general developer-tool discovery, putting package-manager logic in each
tool adapter was rejected because it duplicates install checks; listing every
package and filtering only at presentation was rejected as noisy and costly.

## Proposed product behavior

The primary command should run a local scan and produce a terminal summary,
with explicit output modes for JSON, Markdown, and HTML. A user should be able to choose an
output path and request a more detailed audit without changing the discovery
engine.

The report should distinguish:

- detected evidence versus inferred metadata;
- supported ecosystems versus generic/unknown findings;
- informational, warning, and error audit findings;
- redacted values versus values omitted because they may contain secrets.

Comparison in the MVP will focus on tool presence, reported capabilities, and
audit findings. It will not compare raw configuration values. Ordinary
developer tools without an agent adapter are compared by presence and
installation metadata only, not invented agent capabilities.

The Markdown report should be readable as plain text and render cleanly in
common Markdown viewers. The HTML report should work when opened as a local
file and should not depend on a hosted application or network requests.

## Constraints and implementation calls

- The CLI will target a modern Node.js runtime and use TypeScript so it can be
  distributed as an npm package and called with `npx`.
- The MVP will support Linux, macOS, and Windows. Platform-specific discovery
  will degrade gracefully when a tool or path is unavailable.
- A scan covers both the user's home directory and the current working
  directory. It does not recursively inventory multiple project directories.
- Discovery should use read-only filesystem inspection and safe metadata
  commands from explicitly supported package managers only; it must not invoke
  hooks, plugins, arbitrary discovered binaries, or configuration code.
- A missing package manager is normal. Package-manager probes must be bounded
  and must not install, update, or contact a registry.
- Package-source evidence and direct executable/editor evidence should be
  deduplicated to a single product only with an explicit catalog mapping.
- Platform-specific paths and command availability should be isolated inside
  adapters or discovery utilities so unsupported platforms degrade gracefully.
- Missing permissions, missing optional files, malformed configuration, and
  unknown formats should become structured findings rather than crashes.
- Secret redaction must happen before data reaches either renderer.
- The normalized schema should retain provenance (path, detector, confidence)
  for every discovered item.

## MVP shape

The builder will decide the exact CLI command names, package structure,
normalized TypeScript interfaces, supported operating-system path details,
the initial catalog entries beyond the named tools, redaction rules, audit
rule set, test fixtures, and HTML presentation details,
provided they preserve the goals, constraints, and non-goals above.

The builder should include tests for each supported agent and package-source
adapter, catalog classification/merging, the generic fallback, redaction,
malformed/missing configuration, normalized output, and Markdown/HTML generation.

## Open questions for the builder

Choose sensible defaults for details that do not change the product boundary:
the initial audit rules, exact version/package-manager probes, terminal
formatting, CLI flag names, and the visual styling of the local report.
