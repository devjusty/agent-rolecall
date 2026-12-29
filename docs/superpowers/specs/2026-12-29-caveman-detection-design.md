# Caveman detection design

## Intent

Detect Caveman as a developer tool when its local CLI is installed, so users can find it in agent-rolecall reports.

## Goals

- Recognize the npm package `@caveman-ai/cli` from supported npm and pnpm package sources.
- Recognize the distinctive `caveman` executable through existing PATH detection.
- Report Caveman once as a developer tool when package and executable evidence both exist.
- Record the user-visible detection under `Unreleased` in `CHANGELOG.md`.

## Non-goals

- Detect skill-only or plugin-only installs.
- Add Caveman-specific filesystem probes or adapters.
- Run Caveman or inspect its configuration.

## Approaches

- **Catalog entry only (chosen):** Add package and executable names to `src/catalog.ts`. Existing package sources and the generic developer-tool adapter provide detection and merging.
- **Catalog plus skill/plugin detection:** Also inspect agent-specific skill and plugin locations. This adds cross-agent scope and risks duplicating host component reporting, so defer it.

## Constraints

- Keep all detection read-only and use existing package-manager and PATH checks.
- Treat the package name and executable as Caveman evidence; do not infer installation from generic skill names.
- Add focused tests for package classification and executable-based developer-tool detection.
- Do not change JSON schema or CLI flags.

## Open implementation details

Use id `caveman`, display name `Caveman`, category `developer-tool`, package names `@caveman-ai/cli` for npm and pnpm, and executable `caveman`.
