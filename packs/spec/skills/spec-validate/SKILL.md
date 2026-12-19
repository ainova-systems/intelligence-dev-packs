---
name: spec-validate
description: "Fact-checks a plan against the repository and its source. Returns errors to planning and leaves decisions for the developer. Read-only on code."
argument-hint: "<spec folder or slug>"
agent: spec-architect
context: fork
background: false
---

# Validate a Plan

The pre-execution critic, read as a fresh reader with nothing to defend. A plan is written from what the author believed; this skill re-checks what the repository actually says, because the cheapest place to catch a wrong plan fact is before a subagent builds on it. Run after planning and again when the plan predates its execution branch.

## The spec script

Run `node <spec pack>/skills/spec-validate/scripts/spec.mjs <command>` from the repository root. An installed pack lives in `.intelligence/packages/@ainova-systems/spec`. The script header lists all commands.

- `resolve <key>` prints one repository-relative path or refuses ambiguity. Pass a folder or file path to disambiguate. Lookup spans profile `specs_dir`, `spec_active_dirs` and `spec_archive_dirs`, including flat, yearly, quarterly and year-quarter layouts, and finds folders and single-file records alike.
- `list` prints those specs. `--active` excludes archives, except a spec the current branch moved there. `--feature <slug>` matches plan frontmatter `feature`, falling back to the requirements file. `--ready` matches plan `queue: ready`. Filters combine. Queue selection always checks `status` separately.
- `status <spec>` reads the execution state per `spec-discipline`. `digest <spec>` supplies the approval footer. `check <spec>` checks structure, attribution fields, coverage, executors, paths, question dependencies, lost history and profile `spec_checks`.
- `--body <file>` in place of `<spec>` runs `status`, `check`, `open-questions`, `move-question` and `replace-section` on a plan kept under a pull request body's `## Plan`; `body-plan` writes it there.
- `promote <spec>` turns a single file `<name>.md` into the folder `<name>/` (`spec-plan`); `archive <spec>` moves a finished spec to the archive (`spec-execute` Phase D).

## Steps

1. **Read the spec cold.** Follow `spec-discipline` to find the requirements. For a verbatim intake, compare each `Source:` reference and claim with the captured words. Flag unsupported additions and omissions. Then run `spec.mjs check <spec>`; each problem it prints is a `[plan error]` (step 4).
2. **Re-check every plan fact against the tree**:
   - Open every cited sibling and precedent path - does it exist, does it show what the plan claims, and is it current rather than retired?
   - Re-run the reuse and impact checks the plan's approach rests on (grep the named symbols, confirm the dependents list).
   - Confirm every named rule and command resolves, and that each step's executor covers the files it touches; `check` has confirmed only that it exists and can write.
   - Where the plan states a behavior of the current system, verify it in code, not in docs.
3. **Re-derive the coverage both ways**: every requirement maps to a step or an open question; every step traces back to a requirement or is named setup/infrastructure. Every behavior a step adds traces to a requirement, a `Precedents:` line or a `Defaults:` line. An orphan in either direction, and an untraced behavior, is a finding.
4. **Route each new finding once.** Record it in `## Open questions` with a stable number. Mark a fact the repository settles `[plan error]` with the evidence and required correction. A choice the repository leaves open is a decision in the `spec-discipline` shape.
5. **Return errors directly to planning.** The caller sends the numbered errors to `spec-plan`, which corrects the plan and records each fix under `## Answered questions` with `Answer:` and `Changed:`. The caller then runs a fresh validation. Allow at most two correction rounds per planning run. For each remaining gap replace the error marker with a decision, keeping its number, evidence and options. A failing mechanical check still blocks execution.
6. Report the checked evidence and outstanding decisions to the caller. Only decisions reach the developer through `spec-answer`.

## Verify

- `spec.mjs check` ran and coverage was checked against the source in both directions. Each error has a numbered route back to planning or a recorded answer. The final report names every remaining decision.

## Scope / hand-off

- Plan errors and re-planning after structural answers - `spec-plan`. Decisions - `spec-answer`. Execution - `spec-execute`.

## Constraints
- Read-only on code and docs; the only writes are the spec's question sections.
- A finding never edits the plan directly - a critic who also rewrites is an author with a second hat.
