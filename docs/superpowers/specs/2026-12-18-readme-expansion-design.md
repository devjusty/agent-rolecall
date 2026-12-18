# README expansion design

## Intent

Make the repository README a useful first-run guide for someone who wants a local, read-only inventory of coding agents and curated developer tools. The current 18-line README omits fx and Crush and compresses usage, scope, interpretation, and safety into paragraphs.

## Goals and constraints

- Lead with a quick start, a representative (clearly illustrative) report, and copyable CLI examples.
- Document all current supported agent identities and curated developer tools from `src/catalog.ts`.
- Explain exact CLI options, formats, report status/evidence/audit terminology, scan scope, privacy boundaries, limitations, and local development.
- Derive statements from current implementation; do not claim npm publication, exhaustive discovery, hidden network activity, or guarantees the scanner cannot make.
- Edit `README.md` only for the deliverable. Verify command syntax and output against the repository; no product behavior changes.

## Approaches

- **Expand the repository README (chosen):** one concise but complete entry point, with sections and examples. Keeps first-run answers beside installation and usage.
- Separate guide: might scale for a much larger manual but leaves the README too thin for this CLI.
- Keep a short README: least maintenance, but repeats the present omissions and ambiguity.

## Builder call

Use a representative sample instead of machine-specific output. Distinguish an installed tool from a configuration-only footprint, and say a missing tool in the report is not proof it is absent from the machine.
