# Fabric Detection Design

## Intent

Recognize Fabric as a developer tool when existing package-manager metadata or a distinctive executable proves installation.

## Goals

- Add a `fabric` catalog entry with the official Homebrew formula identifier `fabric-ai`.
- Recognize `fabric-ai` and `fabric` executables on `PATH`.
- Reuse existing package and executable detection, merging evidence into one tool.
- Document the detection and its known coverage limits.

## Non-goals

- Add dedicated filesystem or installer discovery.
- Read Fabric configuration or execute Fabric.
- Detect Arch AUR, Winget, or off-`PATH` Go/installer installs.
- Change CLI flags, report schema, or package-manager probing.

## Constraints

- Keep detection read-only and offline.
- Use catalog mappings; do not add a dedicated adapter.
- Keep existing package identifiers and tool IDs unchanged.
- Record the user-visible detection under `Unreleased`.

## Approaches

1. **Catalog-only (chosen):** map Homebrew formula `fabric-ai` and `fabric`/`fabric-ai` executables. This fits current catalog-driven developer-tool detection with minimal scope.
2. **Dedicated installer discovery:** inspect additional install folders and Windows package metadata. This reaches more installations but needs new discovery rules and tests beyond the requested catalog-based change.

The catalog-only approach was chosen because it recognizes documented Homebrew and executable installs without expanding filesystem or platform-specific behavior.

## Open implementation details

Follow existing catalog, source-test, adapter-test, changelog, README, developer-tools documentation, and roadmap patterns. Keep `fabric-ai` as the package identifier; do not treat a user-defined shell alias as executable evidence.
