# Default docs tree (greenfield)

The structure `spec-init` scaffolds when a project has no existing docs structure to adopt. It follows the [ai-first-docs](https://github.com/ainova-systems/ai-first-docs) model; every folder maps to a recognized documentation standard, so nothing here is arbitrary.

```
repo-root/
├── AGENTS.md                 # Layer B: agent entry; thin router into docs/ (owned by the sync engine - do not clobber)
├── README.md                 # human entry to the repository
├── <lint · boundary · CI configs>   # Layer A: executable constraints (separate setup)
├── tests/                    # Layer A: contract, integration, per-module unit tests
└── docs/                     # Layer C + the human-readable sources of Layer B
    ├── README.md             # index: regenerated map of the whole tree
    ├── model.md              # domain aggregate model (source of invariants)
    ├── glossary.md           # ubiquitous language (source of names)
    ├── rules/R-NNN-*.md      # atomic business rules; one rule = one contract test (1:1)
    ├── features/<feature>.md # what a feature does TODAY (behavior baseline) + EARS criteria
    ├── todo/                 # active specs (Spec-Driven Development); one root per queue when several
    │   ├── <key>-<slug>.md   #   single-file record: sourced requirements, plan, questions, then the verbatim source
    │   └── <key>-<slug>/     #   a spec past the threshold: <key>-requirements.md (verbatim source)
    │                         #   + <key>-plan.md (requirements, coverage, approach, steps, questions)
    ├── changes/<yyyy>/Q<n>/  # delivered specs, moved here, key unchanged, by the pull request that ships them
    ├── decisions/            # ADRs, immutable; date-named yyMMdd-*.md by default (numbered NNNN-*.md via profile)
    ├── architecture/
    │   ├── architecture.md   #   condensed arc42 (one section per heading)
    │   ├── dependency-map.md #   -> compiled into a boundary check (Layer A)
    │   ├── golden-path.md    #   names the reference module
    │   ├── modules/<module-name>.md
    │   └── diagrams/         #   C4 container/component level
    ├── guides/               # Diataxis (human onboarding): tutorials/ how-to/ reference/ explanation/
    └── _inbox/               # QUARANTINE: unclassified/legacy content (non-authoritative)
```

`todo/` and `changes/` are the recommended spec layout for a new project, pinned in its profile:

```
- specs_dir: docs/todo
- spec_folder: date-id
- spec_active_dirs: none
- spec_archive_dirs: docs/changes
- spec_archive: move
- spec_grouping: year-quarter
- spec_min_level: file
```

A second queue adds its root to `spec_active_dirs`. A project with specs already keeps its layout and profile; nothing here moves them.

## The chain: requirements -> feature -> spec -> plan -> code

Each link is found by convention, never by search. Feature docs (`features/`) describe current behavior with durable acceptance criteria. For a change, the requirements capture the source verbatim. The plan opens with numbered EARS requirements and their coverage table, points to the aggregates in `model.md`, the decisions in `decisions/`, and the rules in `rules/` it must not break, and carries the checkboxed work steps the agent ticks. Each step produces code plus its test; CI (Layer A) is the gate - a feature is "done" when the plan's work steps are fully ticked and tests are green before merge.

There is no separate `requirements/` folder: durable product requirements live as acceptance criteria in feature docs; one-off requirements live in specs. A folder is **not** required for every change - only past the `spec-discipline` threshold; below it a change gets a single-file record, or, when profile `spec_min_level` is `none`, a plan in its pull request body.

## Grounding

`decisions/` - MADR 4.0; `guides/` - Diataxis; `architecture/` - arc42 prose + C4 diagrams; `todo/` and `changes/` - Spec-Driven Development; requirements use EARS notation; `AGENTS.md` - the cross-tool open standard, kept as a thin router.

## Adapting to an existing structure

When the project already has docs (e.g. a `Documentation/Features/<Group>/` tree with its own conventions), `spec-init` adopts that structure rather than this one - the folder names differ, the layered intent is the same. Map the project's folders onto the layers (its feature docs = Layer C feature baselines, its decision log = Layer B, its lint/test configs = Layer A) and scaffold only the missing pieces.
