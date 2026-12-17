# spec

The opt-in pack: spec-driven development for projects that adopt it. Not every project migrates to spec-driven, so this ships separately.

Domain **`spec-`** - plan a change as a reviewable spec (requirements and plan), execute it via parallel subagents to an outcome-labeled PR, reconcile docs, record decisions, audit drift.

**Depends on `core`**: the orchestrators invoke `core`'s git and verification skills (`git-commit-push`, `git-open-pr`, `git-finalize-pr`, `git-complete-pr`, `git-merge-pr`, `git-to-base`, `dev-run-tests`). Install `core` alongside it. First-run setup is `dev-init`, then `spec-init`.

## Find a change

Run `node <spec pack>/skills/spec-validate/scripts/spec.mjs` with `resolve <key>` for a single folder or `list --feature <slug>` for the history of a feature. With an installed package, `<spec pack>` is `.intelligence/packages/@ainova-systems/spec`. A duplicate key requires an exact path.

The profile keeps `specs_dir` as the primary root. Add comma-separated repository-relative roots under `spec_active_dirs` and `spec_archive_dirs` as needed. For `spec_folder: date-slug` the entire folder name is the key. A quarterly example is `2026-Q4/261217-export/261217-export-plan.md` beside `261217-export-requirements.md`. Moving the folder keeps its key and original quarter.

`list --active --ready` selects active plans carrying `queue: ready`. Use `status` and `check` to determine whether execution can start. Projects may set `spec_archive_skill` to hand all post-merge writes to their own skill. By default `spec-close` follows the existing project convention.

Full contents and the owner flow are in the [repository README](../../README.md).
