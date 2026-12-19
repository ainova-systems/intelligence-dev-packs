---
description: When a task needs a written plan before code, and how a spec lives - files, status, questions, resources
---

# Spec Discipline

A spec makes AI output reviewable: review becomes output-versus-standard instead of reconstructing intent from a diff. Apply it where it pays:

- **Implement directly**: small, clear, single-module, no contract changes - unless profile `spec_min_level` asks every change for a record.
- **Spec first**: multi-module, contract or API change, new feature, migration risk. Intake is `spec-pull` when a tracker item exists or could be made (it carries provenance and drift keys), `spec-create` for a change no tracker item covers; either way `spec-plan` writes the plan before execution.
- A boundary-crossing change always gets a written contract - every unwritten boundary is an implied contract someone will break.
- No spec ceremony bigger than the change, and a plan is never proof of correctness - the gates decide.

## One change, one key

A spec is a folder of two files or a single file, under one stable key. The default folder is `NNN-<slug>/` with `NNN-requirements.md` and `NNN-plan.md`. Profile `spec_folder` selects the next free number, `date-id` (key `<yyMMdd>-<item id>`, date alone without an item), or `date-slug` (the entire `<yyMMdd>-<slug>` folder name is the key). For dated keys, `spec_grouping` uses the key date for the year or quarter, even on a later move. The recommended naming for every record, file or folder, is `date-id`: `<key>-<slug>`, as in `261219-92-sync-link-newlines` (`261219-sync-link-newlines` without an item); a project keeps the mode it set.

A single-file record is named as its folder would be, plus `.md`, with the key read from that name by the same `spec_folder` rule, and `spec.mjs promote` turns `<name>.md` into `<name>/`. It holds both files' contents in one document: `source_format: verbatim` frontmatter, the plan sections from `## Requirements` on, then `## Source as captured`, which runs to the end, so a heading inside the captured words is never read as the plan's. It exists only under profile `spec_min_level: file`, for a change below the threshold above; past it, or under `folder`, the spec is a folder.

Under the default `none` a change below the threshold gets no repository record: its plan goes into the pull request body under one `## Plan`, sections one level down, replaced on a rerun with every other section kept, or, with no pull request, back to the caller for direct implementation. `spec.mjs --body` reads that plan like a spec's; it has no approval line and no archive.

`spec-plan` picks the shape and promotes a file to a folder in place. Every law here holds for both shapes; where one names the requirements file or the plan, a single file is both.

Create under `specs_dir`. Search all active and archived roots first (`spec-validate`). A re-pull updates the same active spec in place. Keep archived, cancelled and superseded records as history. An ambiguous key needs an exact path. With profile `spec_archive: move`, the pull request that delivers a spec also moves it, key unchanged, to the first `spec_archive_dirs` root under its `spec_grouping` folder (the key's date, else the move's), and new specs start flat in `specs_dir`; a project skill named by `spec_archive_skill` overrides it.

New intakes mark the requirements file `source_format: verbatim` and keep the original words under `## Source as captured`. The plan opens with numbered `## Requirements` and their sources. Without the marker, read the numbered requirements from the requirements file and keep the existing shape. All readers use this split, including approval and execution.

A committed plan holds only what stays true after the commit: no uncommitted-file lists, branch distances, tool versions, line numbers or drifting counts.

## Status follows artifacts

Status is read from what exists, never written as a second answer to a question the files already answer, and `spec.mjs status` (`spec-validate`) is its one reader: requirements only, or a single file without plan sections = `requirements`; an open question standing, or any line under `## Open questions` that is not one = `blocked`; plan present, no open question = `planned`; work steps partially ticked = `in-progress`; all ticked = `completed`. One state cannot be read from artifacts - an abandoned spec looks exactly like one nobody started - so `cancelled` is written, with reason and date, and only by `spec-cancel`. Autonomous mode adds one more written signal, the owner's queue decision (`spec-approve`); see `spec-orchestration`.

With profile `approval: explicit`, a supervised plan also needs the line `spec-approve` writes as the plan's last line, `approved: <name> <yyyy-mm-dd> <digest>`, using `spec.mjs digest <spec>`. It binds the source and derived requirements for verbatim intake and keeps the original `git hash-object` of the requirements file for legacy specs. While that digest matches, the plan reads `approved`; once the requirements move it reads `stale` until `spec-plan` replans, which removes the line.

Optional plan frontmatter `queue: ready` signals availability to a project's picker. It never grants approval or changes `spec.mjs status`. The mode's approval and question checks still apply.

## Questions

- **An open question blocks execution, never planning.** The plan is written and the question lives in it; `spec-execute` refuses while one stands and names each.
- **A question is a fact or a decision.** A fact (a path, a sibling, a command, an executor, what the code does) is found by the agent in the tracker, the docs and the code; one the plan got wrong is a `[plan error]` that `spec-plan` fixes. A decision has more than one defensible answer that nothing in the repository settles and no sensible default covers, and only decisions reach a person.
- **A decision has the three-part shape**: options (`Context:` with the precedents checked, `Suggested:` with what it changes and its evidence, each `Other option:`), `Keep it open:`, and `Your answer:`, plus `Depends on: <n>` when its suggestion rests on another answer. Its number names it for the life of the plan. Decisions are asked one at a time, each once its dependencies are answered, as `dev-working-with-people` asks a question.
- **An answered question is its one line plus `Answer:` and `Changed:`**; the evidence stays in git history, and `spec-answer` can correct an answer later.
- A requirement no step can deliver becomes an open question, never a line in "Risks" - the plan's coverage table enforces this.

## Resources

A spec resolves every resource it requires and stores none: evidence (a render, a screenshot) goes to a gitignored scratch dir; a product asset (an icon, a font, a static file the build ships) enters the product tree via a work step; content goes to the system that owns it, named as a field. An asset merely mentioned is an asset nobody is bringing.

## The docs chain

Feature docs (behavior today) link to a spec (this change) link to code, found by convention not search. At execution end the spec folds back into updated feature docs, durable rules, and decision records (`spec-execute` Phase D, `spec-decision`, `spec-audit-docs`).
