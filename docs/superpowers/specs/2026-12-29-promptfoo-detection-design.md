# Promptfoo CLI Detection Design

## Intent

Recognize Promptfoo as a developer tool when its known package or distinctive executable is present, using existing catalog-driven detection.

## Goals

- Map Homebrew formula `promptfoo` and npm/pnpm package `promptfoo` to one Promptfoo tool.
- Recognize `promptfoo` on `PATH`.
- Document supported evidence and the limits of this detection.

## Non-goals

- Add a pip/pipx package source or inspect Python environments.
- Detect ephemeral `npx` use or off-`PATH` installations.
- Detect the short `pf` alias, which is too generic to use as standalone evidence.
- Add a dedicated adapter, filesystem discovery, configuration reads, or execution.
- Change CLI flags, report schema, or package-manager probing.

## Constraints

- Preserve the read-only, offline scan model.
- Use exact catalog package mappings and existing npm, pnpm, Homebrew, and executable detectors.
- A pip-installed Promptfoo wrapper is detected only if its `promptfoo` executable is on `PATH`; its Python package metadata is not inspected.

## Approaches

1. **Catalog-only (selected):** Add the formula, npm/pnpm package, and `promptfoo` executable to the catalog. This uses existing detectors and keeps Python package inventory out of scope.
2. **Add shared pip/pipx detection now:** Build a reusable Python package source and map Promptfoo's PyPI wrapper. This expands scope across package discovery and other tools.

The catalog-only approach is selected. Shared pip/pipx detection moves from Planned to Potential (not planned) in the roadmap.

## Remaining implementation decisions

- Add source and adapter tests for exact package mappings, executable evidence, merging, and absence of evidence.
- Update the changelog, README developer-tool list, developer-tools catalog page, and roadmap.
- Keep existing detection and report behavior unchanged outside Promptfoo evidence.

## References

- [Promptfoo installation docs](https://www.promptfoo.dev/docs/installation/)
- [Promptfoo README](https://github.com/promptfoo/promptfoo)
- [Promptfoo Python wrapper](https://github.com/promptfoo/promptfoo-python)
