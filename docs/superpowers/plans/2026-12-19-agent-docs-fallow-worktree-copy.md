# Agent Documentation Split Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Move detailed coding-agent coverage from README into `docs/agents.md` and replace it with a short agent list and link.

**Architecture:** Keep README as the concise entry point. Move the coding-agent catalog, agent-specific caveats, and configured MCP coverage into `docs/agents.md`; leave the developer-tool catalog and general report/safety documentation in README.

**Tech Stack:** Markdown documentation.

**Spec:** Approved in conversation: `docs/agents.md` owns verbose agent-specific details; README retains a concise list and link.

## Global Constraints

- Preserve current agent names and coverage details.
- Keep the developer-tool catalog in README.
- Preserve general report, output, and safety documentation in README.
- Do not change CLI behavior or schema.
- Preserve existing untracked MCP plans and specs.

## Review Focus

- Ensure every currently listed coding agent remains discoverable from README.
- Ensure moved caveats and MCP config paths remain present in `docs/agents.md`.
- Ensure README links to the new file using a valid relative path.
- Ensure developer-tool entries remain in README.
- Ensure no agent-specific detail is accidentally dropped or duplicated inaccurately.

---

### Task 1: Move coding-agent details to dedicated documentation

**Files:**

- Create: `docs/agents.md`
- Modify: `README.md`

**Interfaces:**

- Consumes: Current README sections “What it recognizes” and “Configured MCP servers”.
- Produces: `docs/agents.md` as the canonical detailed coding-agent coverage reference; README agent list links to it.

- [x] **Step 1: Create `docs/agents.md`** with the coding-agent catalog, agent-specific caveats, configuration coverage, supported MCP paths/formats/scopes, and unsupported coverage notes currently in README.
- [x] **Step 2: Replace detailed agent sections in README** with a concise coding-agent list and relative link to `docs/agents.md`; retain the developer-tool catalog and general report/safety sections.
- [x] **Step 3: Verify documentation integrity** by checking Markdown diff, agent names, preserved developer-tool table, and README link target.
- [x] **Step 4: Run project checks** with `pnpm check` and `git diff --check`.
