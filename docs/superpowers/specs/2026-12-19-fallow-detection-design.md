# Fallow Detection Design

## Intent

Add Fallow to the developer-tool inventory and report whether each tool is installed, has a configuration footprint, or both.

## Approaches

1. Detect installed Fallow only through the curated executable/package catalog. This preserves current installation semantics but misses projects configured for Fallow.
2. Combine installed detection with project configuration-footprint detection. This distinguishes “installed” from “configured” and is the selected approach.

## Report shape

- Replace ambiguous `status` fields on tool and comparison entries with separate `installed: boolean` and `footprint: boolean` fields.
- Set `installed` when evidence includes an executable, extension, or package; set `footprint` when evidence includes configuration or other tool resources.
- Render both states clearly in terminal, JSON, Markdown, and HTML. Terminal labels include footprint basis when present.
- Keep report `schemaVersion` at `1`; this pre-release format is not a public compatibility commitment.

## Detection scope

- Detect `fallow` executable on `PATH` and npm/pnpm package `fallow` through the existing curated catalog. Cargo installs are detected through their `fallow` executable; do not claim an unverified Homebrew package mapping.
- Detect project-root `.fallowrc.json`, `.fallowrc.jsonc`, `fallow.toml`, and `.fallow.toml` as Fallow configuration evidence.
- A config-only result has `installed: false` and `footprint: true`.
- An executable or package plus supported config has both fields set to `true`.
- Do not treat `.fallow/` cache data or `fallow-mcp` as Fallow CLI installation/configuration.
- Add Fallow to `docs/developer-tools.md`; document the pre-release status in `docs/agents.md` and root `AGENTS.md`.
- Preserve read-only, offline scanning. Report schema and repository conventions remain changeable before public release.

## Verification

Test executable/package catalog mapping, each supported project config file, config-only, installed-only, combined detection, `.fallow/` exclusion, and `schemaVersion: 1` serialization/rendering in all formats. Run focused tests, `pnpm test`, `pnpm check`, and `git diff --check`.
