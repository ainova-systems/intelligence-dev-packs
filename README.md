# intelligence-dev-packs

AI agents write code quickly, but checking that code still lands on senior developers. These packs add a code review and a delivery process to your repository, as rules, agents and skills that your AI coding tools read. A reviewer that did not see the change being written checks it against your project's rules. On a pull request, the review and the verification are recorded as comments: every finding, whether a later commit resolved it, and what was observed for each verification step. The merge and the release stay your decision.

## One real result

From pull request [#94](https://github.com/ainova-systems/intelligence-dev-packs/pull/94) of this repository. The first review blocked the change: an archived plan, which the tool must refuse to edit, could still be edited when its path was typed in a different letter case.

> **[Code review - BLOCK](https://github.com/ainova-systems/intelligence-dev-packs/pull/94#issuecomment-7822631176)**
>
> **Unresolved**
> - Critical - `packs/spec/skills/spec-validate/scripts/spec.mjs:689` - On a case-insensitive filesystem with `spec_archive_dirs: history`, `replace-section history/001-export Approach --from change.md` refuses the edit. Passing `History/001-export` reached the intercepted write to the same archived plan. [...] Check the resolved plan against the physical archive roots before writing and cover the alternate path in a regression test.

The fix, commit [e89e73f](https://github.com/ainova-systems/intelligence-dev-packs/pull/94/commits/e89e73f30fc35af9d1edaabc3dc062deab2499c8), changed the check and added a regression test. The next review read the new commit and was clean:

> **[Code review - CLEAN](https://github.com/ainova-systems/intelligence-dev-packs/pull/94#issuecomment-7822914431)**
>
> **Resolved**
> - Critical - `packs/spec/skills/spec-validate/scripts/spec.mjs:689` - An alternate spelling of the archive path allowed an edit. Both edit commands now check the directory and plan against archive identities at lines 709-710. The regression test refused writes through case variants and directory links and confirmed the archived plan stayed unchanged. [...]

A smaller one: in [#102](https://github.com/ainova-systems/intelligence-dev-packs/pull/102) the [first review](https://github.com/ainova-systems/intelligence-dev-packs/pull/102#issuecomment-7893401785) found that the README examples missed the new package, commit [cf74d72](https://github.com/ainova-systems/intelligence-dev-packs/pull/102/commits/cf74d72ec47a9a4137b589199acb9970cd639c1d) added it, and the [next review](https://github.com/ainova-systems/intelligence-dev-packs/pull/102#issuecomment-7893453526) was clean.

## Try only the review

For an existing git project in Claude Code, without the rest of the process. This copies the core pack's skills into the project's `.claude/skills/` and nothing else: no rules, no agents, no project profile, no pull request labels.

```bash
git clone https://github.com/ainova-systems/intelligence-dev-packs ~/intelligence-dev-packs
cd your-project
CLAUDE_SKILLS_DIR=.claude/skills bash ~/intelligence-dev-packs/scripts/claude-install-global.sh core
echo .claude/ >> "$(git rev-parse --git-path info/exclude)"   # keep the skills out of the review and out of git
claude -p "/dev-review-changes main"     # or type /dev-review-changes main in a Claude Code session
```

- `main` is the base branch. The review reads everything between the merge-base with it and the working tree: commits, staged, unstaged and untracked files.
- It only reads: it does not edit, stage or commit. It lists findings as Critical, Warning and Suggestion, each with a file and line, and ends with a verdict: `BLOCK`, `PASS-WITH-WARNINGS` or `CLEAN`. It checks against your project's own rules, where it has any, and against the surrounding code.
- The skill names the packs' reviewer agent, `dev-code-reviewer`, which this path does not install. Claude Code 2.1.352 printed a note that the agent was not loaded (with `claude -p`, on standard error) and ran the review on its general-purpose agent. The [Quick start](#quick-start) installs the agent and the rules the review checks against.
- Without `CLAUDE_SKILLS_DIR`, the script installs into `~/.claude/skills/`, for every project. To remove the skills, delete the installed folders and the `.claude/` line that step added to `.git/info/exclude`.

## Quick start

The packs ship as [Intelligence Packages](https://github.com/ainova-systems/intelligence), installed with the Intelligence CLI. Needs Node.js 18+, git, bash and awk.

```bash
npm install -g @ainova-systems/intelligence

cd your-project
intelligence init --targets claude              # claude, cursor, copilot, codex, pi, opencode, antigravity
intelligence registry add https://github.com/ainova-systems/intelligence-dev-packs.git
intelligence package add @ainova-systems/core   # add @ainova-systems/spec for spec-driven projects, @ainova-systems/herdr for agents under Herdr Core
```

`init` writes `intelligence.yaml` and `intelligence.lock`; commit both. What each command records, and how versions resolve, is in [How it lands in your repository](#how-it-lands-in-your-repository).

Then run **`dev-init`** so the agent pins the project profile, creates the `ai:*` labels, copies the pack PR template when the repo has none, and merges the harness permission rules. It reports what it filled, what it left, and any project rule that overlaps a package rule. It does not commit. If the spec pack is installed, `spec-init` is the next step.

After that, `/dev-review-changes main` runs the review on the packs' own reviewer agent, against the packs' rules and your project profile.

## What you get

Shared AI-first engineering practices, packaged as portable rules, agents, and skills. Author the workflow once, reuse it in every repository, and let both your team and your AI coding agents read the same source.

| Pack | Install when | Contents |
|---|---|---|
| **core** (`dev-`, `git-`)<br>`@ainova-systems/core` | Always - it is universal | 7 always-on rules (skill-first, context engineering, verification gates, rollback safety, commit conventions, git workflow, working with people), 3 agents (code reviewer, QA verifier, test engineer), 17 skills: init, deliver a task end to end, deliver the next queue item, return to the integration branch, tests, diff review, handoff, commit+push, open PR, drive the PR rounds, verify the PR's own steps, review the PR diff, complete the PR, resolve conflicts, merge, release, secret scan; references on writes into systems people own and on the pull request label mechanics |
| **spec** (`spec-`)<br>`@ainova-systems/spec` | Opt-in, depends on core | The spec-driven lifecycle: 2 rules (spec discipline, multi-agent orchestration), 2 agents (architect, docs writer), 15 skills from tracker intake through plan, adversarial validation, execution, and docs upkeep |
| **herdr** (`dev-`)<br>`@ainova-systems/herdr` | Opt-in, depends on core; the project's agents run under Herdr Core (`hc`) | 1 skill, `dev-coordinate-agents`: routes a change to the agent that owns it, starts or continues that agent locally or on another machine, and tracks it to a verified result |

Artifact-by-artifact catalog: [`packs/README.md`](packs/README.md).

## Configure for your project

Nothing is wired by hand. Skills read the repository - default branch from git, an `origin/develop` as the integration branch, typecheck/lint/test commands from the manifests, PR platform from the remote - and ask once only when something is genuinely ambiguous.

To pin those answers so nothing is re-detected or re-asked, run `dev-init`. It declares the branch model, verification commands (including an optional single gate-runner via `verify`), PR platform and merge method, release flow, the tracker, and the docs structure. It is generated and filled from your repo - never copied or hand-edited - and rides as an always-on rule.

Hard invariants can be backed by machinery rather than prose - force-push, blanket-stage, `--no-verify` and commands that discard uncommitted work denied outright, a push to a protected branch denied by a hook unless every path it changes is one the profile lets go there directly, tool attribution off, and the merge, the tag push and the release object prompting the owner at the command, except `git-create-release`'s own release script, which runs on that skill's owner gate: `dev-init` merges the pack's `templates/claude-settings.json` into the project's `.claude/settings.json`, and [docs/enforcement.md](docs/enforcement.md) maps each invariant to its mechanism.

## One task, one flow

The pack's git skills each own one step, and driving the chain by hand means relaying every hand-off. **`dev-deliver`** drives that chain as one flow: it interviews until the goal and the expected result are explicit, implements, and takes the pull request to accept-ready; the merge and the release then run on the owner's two gates.

- **Four phases** - interview, implement, review, release - and the owner is interrupted only between them. A question raised inside a phase ends that phase rather than parking inside it.
- **Two owner gates**, accept and release, asked at the boundary each governs or both upfront (profile `flow_approvals`). Neither is ever inferred.
- **Resumable from anywhere**, with no state file: branch, commits, pull request, its labels and their freshness, and the tag already say which phase a change is in.
- **It adopts the project's flow.** Each phase resolves its owner from the profile, then from the installed catalog, then falls back to its own behavior - a project that ships its own intake or execution skill (the spec pack's `spec-pull` / `spec-create` and `spec-execute`, or your own) has that skill run the phase, and the run picks up whatever that skill left undone.
- **The interview's acceptance criteria become the PR's verification section**, which `git-verify-pr` later executes against the running change - so "done" means the owner's expectation was observed, not that CI was green.

## The spec lifecycle (spec pack only)

A project without the spec pack still uses `core` standalone - the git/PR/review/release skills and the discipline rules work on their own.

With it, the flow runs in one of two execution modes (profile `execution_mode`):

**Supervised (default)** - `spec-pull` copies the tracker description and comments verbatim with attribution. `spec-create` captures a brief and answers the same way. Following the [intake decision](docs/decisions/261107-intake-copies-tracker-text-verbatim.md), `spec-plan` writes numbered requirements with sources and maps each to a step or question. `spec-validate` sends repository errors back to planning. `spec-answer` handles decisions. Older specs keep their requirements in the original file.

A plan with no open question authorizes supervised work by default. `spec-execute` leaves the changes uncommitted on the feature branch. Projects can require explicit approval or continue through a pull request. The [spec pack](packs/spec/README.md) describes lookup, single-file records for small changes, and archival inside the delivering pull request.

**Autonomous** - the owner touches the work at three gates; everything between runs unattended.

| Step | Who | Skill |
|---|---|---|
| 1. State the task | **Owner** | - |
| 2. Spec written (requirements + plan) | AI | `spec-pull` / `spec-create`, then `spec-plan` |
| 3. **Gate 1 - review and approve the spec** | **Owner** | `spec-approve` |
| 4. Implementation: branch, parallel subagents, tests, milestone commits | AI | `spec-execute` |
| 5. PR opened | AI | `git-open-pr` |
| 6. Rounds until every success factor holds on one commit: CI green, steps verified, diff reviewed | AI | `git-finalize-pr` -> `git-verify-pr` / `git-review-pr` |
| 7. Threads resolved, one outcome recorded | AI | `git-complete-pr` |
| 8. **Gate 2 - accept the PR** | **Owner** | - |
| 9. Squash-merge, close the spec, cleanup | AI | `git-merge-pr` -> `spec-close` |

`spec-execute-next` drains the approved queue for scheduled or looped runs, and every autonomous run ends at a labeled PR: one outcome (`ai:completed`, `ai:manual`, `ai:failed`) plus the success factors it earned (`ai:verified`, `ai:reviewed`), each valid only for the commit that earned it, so a push invalidates them and `git-merge-pr` refuses a stale one. `spec-cancel` retires a dropped or superseded spec with a recorded reason. Before the first spec, `dev-init` then `spec-init` scaffold the core setup and the in-repo docs substrate, adopting a project's structure rather than imposing one.

## Design principles

1. **Context engineering over prompt engineering.** Output quality is governed by the information environment in the repository, not by prompt tricks.
2. **Maximum context in the repository.** Conventions, decisions, and domain knowledge are durable repo artifacts that humans and agents both read.
3. **Skill-first.** Repeatable work starts from a skill, so output stops depending on who prompted it, and capability compounds with the catalog.
4. **Spec discipline at the right threshold.** Small clear tasks ship directly; boundary-crossing work gets requirements and a plan first.
5. **Consistency over creativity in execution.** The spec is the contract; subagents receive pointers to the same sources, never re-explained instructions.
6. **Verifiability and rollback over trust.** Strict gates catch AI errors before production; reversible changes make the remaining errors cheap.

## How it lands in your repository

`init` writes `intelligence.yaml` and `intelligence.lock` - both committed - and renders each enabled tool's native files. `registry add` is what makes this repository's package names resolvable: names resolve only through registries the project has explicitly trusted, so nothing installs from a guessed URL. `package add` records the name and pins the resolved tag and commit in the lock.

Two blocks in `intelligence.yaml` - the trusted registry, and the packages themselves. `package add` records `^` and the newest tag of this repository for every package, so the example shows what it records while 0.25.1 is the newest:

```yaml
registries:
  - "https://github.com/ainova-systems/intelligence-dev-packs.git"

packages:
  "@ainova-systems/core":
    version: "^0.25.1"
  "@ainova-systems/spec":       # spec-driven projects only
    version: "^0.25.1"
  "@ainova-systems/herdr":      # agents under Herdr Core (hc) only; first released in 0.24.0
    version: "^0.25.1"
```

- **The manifest records intent, the lock records the resolution.** A package entry carries only the requested `version:` range (or a deliberate `ref:` pin); the resolved repository URL, subpath, tag and commit SHA live in the committed `intelligence.lock`. After a fresh clone, `intelligence sync` restores exactly that commit without consulting a registry.
- **Versions are this repository's git tags.** A range like `^0.18.0` matches stable `x.y.z` tags; prerelease tags are invisible to ranges. Read [CHANGELOG.md](CHANGELOG.md) between versions for renamed or removed artifacts.
- **Package content is not vendored into your tree.** It lands in the gitignored store at `.intelligence/packages/@ainova-systems/<name>/`, and the CLI renders it into each tool's own files.
- **Your artifacts win.** Package sources precede project sources, so a same-named artifact in `intelligence/rules|agents|skills` deliberately overrides package content.
- **Other modes** - global Claude Code skills (`scripts/claude-install-global.sh`), plain copy, and installing straight from the repository without a registry - are in [docs/integration.md](docs/integration.md), along with uninstall and the migration from intelligence-sync.

## Compatibility

- **Intelligence CLI**: the packages install with the current CLI (`npm install -g @ainova-systems/intelligence`). `registry add` requires a registry repository to publish an `index.yaml` at its root; this repository does, mapping `@ainova-systems/core`, `@ainova-systems/spec` and `@ainova-systems/herdr` to their subpaths.
- **Migrating from intelligence-sync**: that engine is archived at v0.10.4 and replaced by the CLI. Convert an existing project with `intelligence init --preview`, review, then `intelligence init --apply` - it preserves project-owned sources and replaces the vendored engine.
- **Tools**: Claude Code, Cursor, GitHub Copilot, Codex, Pi, OpenCode, Antigravity, and AGENTS.md readers. The packs also work with no engine at all, consumed directly by any tool that reads `SKILL.md` folders.
- **Naming**: every artifact carries a domain prefix (`dev-`/`git-`/`spec-`), so package content never collides with project artifacts or the reserved `intelligence-` meta-skills.

## Versioning

Semantic versioning, history in [CHANGELOG.md](CHANGELOG.md). Pin `ref:` to a tag for reproducible setups; track `main` for the latest practices. Planned improvements live in [ROADMAP.md](ROADMAP.md).

## Related

- **[Intelligence](https://github.com/ainova-systems/intelligence)** - the open-source CLI that versions, distributes and renders these packages into every IDE your team uses (Claude Code, Cursor, GitHub Copilot, Codex, Pi, OpenCode, Antigravity). intelligence-dev-packs is the shared content; Intelligence is how it reaches each tool.

## About

Built and maintained by [Ainova Systems](https://www.ainovasystems.com). Extracted from running multiple AI-coded enterprise systems in daily production, where AI writes the majority of the code.

## License

MIT. Copyright 2026 Ainova Systems.

---

Created by **[Dmitrij Zykovic](https://www.linkedin.com/in/dmitrijz/)** - Fractional CTO at [Ainova Systems](https://www.ainovasystems.com).

Helping engineering teams adopt AI-First SDLC and build autonomous AI engineering pipelines.

[LinkedIn](https://www.linkedin.com/in/dmitrijz/) · [Advisory & Consulting](https://www.ainovasystems.com)
