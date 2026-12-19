---
name: spec-create
description: "Captures a brief verbatim for planning when no tracker item covers the task. Tracker intake is spec-pull."
argument-hint: "<task description, brief, or feature name>"
---

# Create a Spec

The manual intake, for a change no tracker item covers: something settled in a conversation, a decision from a call, a defect found in passing. Ambiguous scope triggers a grill - a relentless, checkpointed interview. When a tracker item exists or could be made, `spec-pull` is the intake instead - it carries provenance and drift keys this path cannot, so say that out loud before proceeding.

It produces the requirements - `NNN-requirements.md`, or the single file `<name>.md` under profile `spec_min_level: file` (`spec-discipline`) - and hands to `spec-plan`, which writes the plan beside or into it - the same second half `spec-pull` hands to, so the chain reads identically whichever intake ran.

For a scope update, append the new words with attribution to the existing capture. Keep earlier answers and the spec key. A legacy spec keeps its original format (`spec-discipline`).

## Resolve the docs structure (profile, then learn, then default)

1. Profile pins it: `specs_dir`, `features_dir`, `spec_grouping` (`flat` | `quarterly` | `yearly` | `year-quarter`) in `dev-project-profile.md`.
2. Else learn from the project: locate the existing spec/plan area and read the most recent shipped spec end-to-end - it is the structural template.
3. Greenfield default: `docs/specs/NNN-<slug>/` with `NNN-requirements.md` + `NNN-plan.md` - both files carry the folder's key (profile `spec_folder`, `spec-discipline`); `quarterly` grouping nests as `docs/specs/<yyyy>-Q<n>/NNN-<slug>/`, `yearly` as `docs/specs/<yyyy>/NNN-<slug>/`, `year-quarter` as `docs/specs/<yyyy>/Q<n>/NNN-<slug>/` - except under profile `spec_archive: move`, where new specs start flat and only the archive is grouped.

If the project has no docs substrate yet (no `model.md` / `features/` / `specs/`), run `spec-init` first to scaffold it - this skill writes one change spec into an existing structure, it does not bootstrap the whole tree.

## Steps

1. **Deep learning first.** Read the feature doc for the touched area (`features_dir`), the project rules, the decision records, and the closest shipped sibling spec end-to-end. Note rules the request might contradict - rules win; flag conflicts now.
2. **Capture the source.** Search `spec.mjs list` (`spec-validate`) before allocating a key per `spec-discipline`. For a new spec write `source_format: verbatim` in the requirements frontmatter. Under `## Source as captured` keep the exact brief and interview exchange, attributed to their speakers.
3. **Clarify ambiguous scope.** Ask one question at a time in the `spec-discipline` shape, dependencies first. Follow `dev-working-with-people`.
   - A question the codebase or docs can answer is answered there, never asked.
   - Sharpen fuzzy terms against the project's glossary/domain model; surface code-vs-statement contradictions immediately.
   - Stress-test domain relationships with concrete edge-case scenarios that force precise boundaries.
   - **Checkpoint every answer** verbatim in the capture with the question it answers.
   - Preserve an unanswered question as asked, naming its owner for planning.
   - Clear, small scope - skip the grill and say so.
4. **Hand to `spec-plan`** with the feature doc and unresolved points. It derives requirements, records questions and maps coverage. Decisions that pass the ADR gate go to `spec-decision`.

## Verify

- The capture holds the brief and each answer word for word. The plan traces each requirement to a source and records remaining decisions.

## Scope / hand-off

- Intake from a tracker item - `spec-pull`. Writing the plan - `spec-plan`. Plan fact-checking - `spec-validate`. Resolving open questions - `spec-answer`.
- Code, branches, PRs - out of scope: `spec-execute` owns execution.
- Decisions made while grilling - `spec-decision`.

## Constraints
- A spec is required only past the threshold (multi-module, contract change, migration risk, new feature), or for every change when profile `spec_min_level` asks for one. For a small clear task with no record required, say so: its plan goes in the pull request body or back to the caller (`spec-discipline`).
- Never invent structure: the closest shipped sibling spec is the template. No sibling and no profile - use the default and say so.
- Never start implementation in this skill, even the "obvious" parts.
