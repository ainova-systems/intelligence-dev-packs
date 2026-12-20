# Packs

Two ideas that are deliberately **decoupled**:

- **Pack** (`packs/<name>/`) is an *adoption unit* - what you install and version together.
- **Domain prefix** (`dev-` / `git-` / `spec-`) is a *namespace* on each artifact - what keeps names clear and collision-free in the flattened tool output.

A pack may hold more than one domain, and a domain stays stable even if packs are re-grouped later. That decoupling is what keeps the layout changeable: artifacts are identified by their domain prefix, not by which pack folder they currently sit in.

| Pack | Domains | Scope | Depends on |
|---|---|---|---|
| **core** | `dev-`, `git-` | Universal - engineering discipline, session hygiene, git/PR/release. Install everywhere. | - |
| **spec** | `spec-` | Opt-in - spec-driven development (plan, execute, docs). | core |
| **herdr** | `dev-` | Opt-in - coordinating agents that run under Herdr Core (`hc`). | core |

## Catalog

### core - `dev-` domain (engineering discipline and session hygiene)

| Artifact | Kind | Role |
|---|---|---|
| `dev-skill-first` | rule | Check the skill catalog before improvising a workflow |
| `dev-context-engineering` | rule | Conventions, decisions, and domain knowledge live in the repo |
| `dev-verification-gates` | rule | Typecheck, lint, tests pass before every commit; gates never weakened |
| `dev-rollback-safety` | rule | Reversible migrations, feature flags, expand-contract sequencing |
| `dev-working-with-people` | rule | Reports open on the result in the reader's language, one decision per question, one yes per stage, the scope that was asked |
| `dev-external-writes` | reference | Writes into systems people own: a script subcommand per write, a dry run unless `--apply` comes last, exact allow-list entries, content the layer does not own sent back unchanged |
| `dev-code-reviewer` | agent | Reviews changes and PRs for correctness, conventions, tests, security, and the PR's own claims (read-only) |
| `dev-qa-verifier` | agent | Executes a change's declared verification steps against the running software (read-only) |
| `dev-test-engineer` | agent | Test strategy and coverage across all levels |
| `dev-init` | skill | After installing core: profile, labels, PR template, harness permission rules, and a report of where repository protection and the profile disagree |
| `dev-deliver` | skill | One task from interview to released change: four phases, subagents per phase, pauses only at the boundaries, resumable from git and the PR |
| `dev-run-tests` | skill | Typecheck, lint, tests with scope detection and failure analysis |
| `dev-review-changes` | skill | Read-only diff review with severity verdict |
| `dev-handoff` | skill | Self-contained continuation prompt for a fresh session |
| `dev-deliver-next` | skill | The next non-conflicting queue item (or the next N in parallel worktrees), reserved as a draft PR, then `dev-deliver` |

### core - `git-` domain (git / PR / release)

| Artifact | Kind | Role |
|---|---|---|
| `git-commit-conventions` | rule | Commit message format, PR body audience, push discipline, forbidden trailers |
| `git-workflow` | rule | Branch model, protected branches, feature-branch flow, and the law of the autonomous PR labels |
| `git-pr-labels` | reference | How the autonomous PR labels are written and read: the stage report, a state change, a refused claim, freshness, the forge's capabilities |
| `git-commit-push` | skill | Verified milestone commit and fast-forward push |
| `git-open-pr` | skill | Open a PR for the branch, filling the repo's template or the pack default; profile-driven target and Risk/Size |
| `git-resolve-conflicts` | skill | Semantic conflict resolution, full gates after |
| `git-finalize-pr` | skill | Orchestrates the PR rounds: CI to green, verification, review, fixes - until every success factor holds on one commit |
| `git-verify-pr` | skill | Executes the PR's own verification steps against the running change (`ai:verified`) |
| `git-review-pr` | skill | Reviews the PR diff against the rules and against what the PR claims (`ai:reviewed`); a re-review after a push judges only the new commits when no rebase or base merge intervened |
| `git-complete-pr` | skill | Answers and resolves every review thread, then records the one outcome (`ai:completed` / `ai:manual` / `ai:failed`) |
| `git-merge-pr` | skill | After owner accept: guard-checked squash-merge, base sync, cleanup; the merge command itself prompts the owner |
| `git-create-release` | skill | Pending-step review, owner gate, version, changelog, tag per the project's release flow; its bundled script tags and publishes on the owner gate |
| `git-scan-secrets` | skill | Credential scan over diff, tree, or history |
| `git-to-base` | skill | Return to the integration branch and clean away merged local branches and worktrees |

The pack also ships two templates besides the profile schema. `dev-init` merges `packs/core/templates/claude-settings.json` into the project's committed `.claude/settings.json` so the invariants the rules state in prose are machinery too: force-push, blanket staging, `--no-verify` and commands that discard uncommitted work are denied outright, a `PreToolUse` hook (`dev-init`'s `scripts/guard-push.mjs`) denies a push to a protected branch unless every path it changes matches the profile's `direct_lane` and asks before a push that carries a release tag, tool attribution is off, and the merge, the tag push and the release object prompt the owner at the command rather than relying on who invoked the skill - except the scripts the skills bundle, `git-create-release`'s release script among them, which are allowed and run on the gate of the skill that calls them ([docs/enforcement.md](../docs/enforcement.md)). `packs/core/templates/dev-qa-checks.md` is the schema for the optional standing-checks file the profile's `qa_checks` points at - what `git-verify-pr` adds for any change touching an area, whatever that change says about itself.

### spec - `spec-` domain (depends on core)

| Artifact | Kind | Role |
|---|---|---|
| `spec-discipline` | rule | When a change needs a spec, and the docs chain |
| `spec-orchestration` | rule | Multi-agent doctrine: consistency, delegation by pointers, PR labels |
| `spec-architect` | agent | Authors specs, ADRs, module boundaries |
| `spec-docs-writer` | agent | Documentation and decision records in sync with code |
| `spec-init` | skill | After `dev-init`: scaffold the in-repo docs substrate and migrate existing docs into it, drafting core docs from code |
| `spec-pull` | skill | Pull one tracker item into a spec, read-only, with drift keys; re-pull updates the same spec in place |
| `spec-create` | skill | Manual intake when no tracker item covers the change: keeps the brief and answers verbatim |
| `spec-plan` | skill | Derives numbered requirements in the plan with source references, coverage, approach with precedents, checkboxed work steps naming outcome, place, executor and check; replans in place |
| `spec-validate` | skill | Adversarial pre-execution fact-check of the plan against the repo; repository errors return to planning, open decisions go to the developer; `scripts/spec.mjs`, the spec's state and the plan's mechanical checks every spec skill runs |
| `spec-answer` | skill | Resolve a blocked spec's open questions with the developer; answers move with a `Changed:` line |
| `spec-approve` | skill | Record the owner's gate-1 decision: `status: approved` entering the autonomous queue, or the supervised approval line under profile `approval: explicit` |
| `spec-execute` | skill | Planned spec executed via parallel subagents; supervised - ends unstaged for developer review, autonomous - to an outcome-labeled PR |
| `spec-continue` | skill | Resume a mid-flight spec from its branch, on any machine: inherited-work drift audit, then execution |
| `spec-execute-next` | skill | Autonomous mode: drain the approved queue - pick the highest-value spec, drive it end-to-end, close merged specs, reset |
| `spec-close` | skill | Post-merge: confirm shipped and docs reconciled, archive per convention |
| `spec-cancel` | skill | Retire a spec (cancelled / superseded) with a recorded reason; reconcile its draft docs |
| `spec-document` | skill | Write/update one docs artifact (feature, rule, glossary, model, architecture) from code |
| `spec-decision` | skill | ADR behind a three-condition gate, date-named by default; binding on merge, or accepted in place later where profile `decision_lifecycle` allows a proposed record |
| `spec-audit-docs` | skill | Docs claims audited against code: drift vs violation |

### herdr - `dev-` domain (depends on core)

| Artifact | Kind | Role |
|---|---|---|
| `dev-coordinate-agents` | skill | Routes a change to the agent that owns it and coordinates local or remote `hc` sessions: one writer per change, confirmed receipt, tracking to a verified result; stops when `hc` is absent |

## Selecting a pack

- **Registry package** (default): `intelligence registry add https://github.com/ainova-systems/intelligence-dev-packs.git`, then `intelligence package add @ainova-systems/core` (add `@ainova-systems/spec` for spec-driven projects, `@ainova-systems/herdr` for agents under Herdr Core). See the root [README](../README.md#how-it-lands-in-your-repository).
- **Explicit source** (no registry): `intelligence package add github:ainova-systems/intelligence-dev-packs#packs/core --name @ainova-systems/core` - the `--name` is required here, since the packs share one repository.
- **Global install**: `bash scripts/claude-install-global.sh` installs every pack, the opt-in ones included; `… core` installs only core.

## Adding a pack or a domain

- **New domain inside an existing pack**: add the prefix to `KNOWN_PREFIXES` in `scripts/validate-pack.sh`, then name artifacts `<prefix>-...`.
- **New pack** (a genuinely separate adoption unit, e.g. a stack pack `react`): create `packs/<name>/` with `rules/`, `agents/`, `skills/`, add a row to this table and the root README, and ensure `bash scripts/validate-pack.sh` passes.

Keep packs by adoption boundary, not by concern: split only when someone would genuinely install one without the other.
