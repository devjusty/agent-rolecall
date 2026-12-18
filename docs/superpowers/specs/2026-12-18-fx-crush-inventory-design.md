# fx and Crush Inventory Support

## Intent

Extend the local Agent Inventory CLI to recognize Vercel Labs fx and Charmbracelet Crush as two distinct coding agents. Someone scanning a machine should see each agent's installed binary, supported package source, and relevant local configuration/extension footprint without running either agent or exposing configuration values.

## Scope and constraints

- Preserve the existing offline, read-only, bounded scan and sanitized output across terminal, JSON, Markdown, and HTML.
- Add catalog identities `fx` and `crush` in the agent category; discover the `fx` and `crush` executables on PATH.
- Map Crush's verified Homebrew formula `crush` and npm/pnpm package `@charmland/crush`. Do not treat `libfx`, the embeddable SDK, as the fx CLI; no unverified fx package mappings.
- Recognize fx's `FX_HOME` (when valid), otherwise `~/.fx`, user `settings.json`, user `mcp.json`, project `.fx.json` and `.mcp.json`, user/project `.fx/skills`, shared `.agents/skills`, and its user/project instruction files. Do not read sessions or credentials.
- Recognize Crush's user XDG/default `crushrc` and project `crushrc`/`.crushrc` as presence-only because they are Bash; parse user/project `crush.json` and `.crush.json` as static configuration; discover user/project skills and plugins from verified directories, and identify JSON hook event names without emitting commands. Avoid executing scripts, loading plugins, or following untrusted paths. Scope stays at home and current working directory rather than traversing every repository ancestor.
- Use existing adapters, package probes, scan merging, auditing, and renderers; add focused fixture tests for both agents, package identity and safe output. Treat missing or malformed files as existing scan conventions do.

## Approaches

1. **Catalog entries only:** smallest change, but misses agents installed without a mapped package and config-only footprints.
2. **Generic directory matching:** broader coverage, but loses distinct identity and creates ambiguous ownership of shared `.agents/skills`.
3. **Two focused adapters plus catalog mappings (chosen):** aligns with existing agents and preserves distinct evidence and conservative attribution, at the cost of a few adapter tests and files.

## Builder calls and non-goals

Use the documented paths above, and do not guess plugin/skill paths from package presence. A shared skill folder can be attributed as compatible evidence to both agents rather than a unique installation proof; the report's installation status should distinguish footprint from confirmed binary/package installation. No new package managers, network probes, runtime health commands, broad filesystem search, or migration of existing adapters.
