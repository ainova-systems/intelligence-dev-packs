# spec

The opt-in pack: spec-driven development for projects that adopt it. Not every project migrates to spec-driven, so this ships separately.

Domain **`spec-`** - plan a change as a reviewable spec (requirements and plan), execute it via parallel subagents to an outcome-labeled PR, reconcile docs, record decisions, audit drift.

**Depends on `core`**: the orchestrators invoke `core`'s git and verification skills (`git-commit-push`, `git-open-pr`, `git-finalize-pr`, `git-complete-pr`, `git-merge-pr`, `git-to-base`, `dev-run-tests`). Install `core` alongside it. First-run setup is `dev-init`, then `spec-init`.

## Find a change

Run `node <spec pack>/skills/spec-validate/scripts/spec.mjs` with `resolve <key>` for a single spec or `list --feature <slug>` for the history of a feature. With an installed package, `<spec pack>` is `.intelligence/packages/@ainova-systems/spec`. A duplicate key requires an exact path.

The profile keeps `specs_dir` as the primary root. Add comma-separated repository-relative roots under `spec_active_dirs` and `spec_archive_dirs` as needed. For `spec_folder: date-slug` the entire folder name is the key. A quarterly example is `2026-Q4/261217-export/261217-export-plan.md` beside `261217-export-requirements.md`. Moving the folder keeps its key and original quarter.

`list --active --ready` selects active plans carrying `queue: ready`. Use `status` and `check` to determine whether execution can start.

## Record shapes and archival

A spec is a folder of two files or, under profile `spec_min_level: file`, a single `<name>.md`, named as its folder would be, for a change below the spec threshold; `spec_min_level: folder` makes every change a folder, and under the default `none` it gets no repository record, its plan going in the pull request body. `spec-plan` promotes a single file to a folder of the same name and key when the change grows. The recommended name for every record is `<yyMMdd>-<item id>-<slug>` (`spec_folder: date-id`).

With `spec_archive: move`, the pull request that delivers a spec also moves it to the first `spec_archive_dirs` root under its `spec_grouping` folder, so a protected base needs no post-merge commit and `spec-close` only confirms. Projects may instead set `spec_archive_skill` to hand all post-merge writes to their own skill. With neither, `spec-close` follows the existing project convention.

A new project is recommended `docs/todo/` as the active queue (one root per queue when several) and `docs/changes/<yyyy>/Q<n>/` for delivered specs, with single-file records by default; `spec-init`'s docs tree lists the profile keys. Existing projects keep their layout.

Full contents and the owner flow are in the [repository README](../../README.md).
