---
name: dev-coordinate-agents
description: "Delegates changes to the agents that own them and coordinates local or remote Herdr Core (hc) sessions: launch, steer, track, hand off, stop. Writing a prompt for a fresh session of the same work is dev-handoff."
argument-hint: "[action] [machine, space, checkout, agent or terminal] [task and reporting preference]"
---

# Coordinate agents through Herdr

Get work done by the agent that owns it, in a session whose place, task and result are verified. Every command and its syntax comes from the installed guides.

## Pre-flight

1. `hc --version`. When `hc` is missing or its core does not answer, report that and STOP: no other terminal multiplexer, subagent or direct shell stands in for it.
2. Read `hc --skill`, and `herdr-app --skill` when the work needs a visible tab or space. Without `herdr-app` on this machine, report that visible placement is unavailable here and continue only with what `hc` alone covers.

## Route by ownership

Identify who maintains each repository, host configuration and deployment before choosing a terminal. A machine can hold several projects, a project can span several machines, and an account on a managed machine gives no authority over its project.

| Intent | Action |
|---|---|
| Prompt or status only | Return the brief unsent, or inspect once. Leave sessions unchanged. |
| Work owned here | Continue here unless the operator requests delegation. |
| Change owned elsewhere | Send the outcome to the owning project's agent. It runs its own workflow and performs every write: fixes, Git operations, tracker updates, deployments, releases. Inspections from here stay read-only. |
| Mixed request | Split by owner, one writer per change. Run independent tasks and preflight in parallel, and release dependent work when its prerequisite is verified. |
| Launch, steer, monitor, stop or hand off | Operate only on the requested sessions. Stopping monitoring, interrupting work and closing a tab are three different requests. |

## Resolve the target

1. Match machine, space ID, checkout and agent together, from the live listings. A local space and a remote machine can share a name, and the selected tab, a space's original folder and the agent's current directory can all differ, so read the terminal's foreground program and current directory. Confirm a remote account and checkout with read-only commands.
2. Machine, client, checkout, session and reporting cadence are independent choices, and an explicit target wins. Reuse a worker already on the same task unless a new session was requested. Otherwise use the project's space on the current machine, and, when it has none and the request allows it, the one authorized connected target. Settle competing copies by account, repository remote, worktree and branch, and report what stays ambiguous before dispatch.
3. Use only connections the coordinating account is permitted to use. Before registering a machine, check the SSH client the core actually launches, and the key exchange it negotiates, against the project's own host-security rule when it has one; a shell alias does not change which client a separate process starts. Registration, provisioning, authentication and cloning each need their own scope.
4. A destination that is missing, disconnected, ambiguous or outside that account's authority is reported as that specific gap. A local worker, another machine or a private chat thread never silently replaces it.

## Dispatch

Give the worker a self-contained brief: checkout, owned scope, outcome, dependencies, allowed stages, exclusions, required checks, evidence to return. Pass on the operator's actual authorization; a request to release one project grants no merge or release in another. Ask the worker to follow its project's instructions and to report blockers in the same tab.

| Request | Action |
|---|---|
| Continue an existing agent | Confirm the terminal and read its last turn. Send a follow-up only on the condition that the agent is idle, and requested live steering only on the condition that it is working on that task. |
| Resume a closed session | Take the session ID from the target agent's own history and launch its documented resume command in the correct checkout. A live session continues in its existing terminal. |
| New visible session | Open a tab in the exact space ID with an explicit target folder, a descriptive name, an interactive agent and the brief as its first task, leaving focus where it is unless asked to switch. A tab inherits its space's machine. |
| New space | Open it with an explicit machine and folder. When only a tab was requested and no suitable space exists, resolve placement first. |
| Background terminal | Start a named background terminal in the target folder, outliving this session when the worker is independent. It is not a visible tab. |

Pass the brief as its own argument, never spliced into a shell line. Carry the requested review mode into each new session through an option the agent's own help lists, with its sandbox and approval checks in force; report an unsupported option.

## Track

1. **Checklist.** Keep one across projects, a row per task. For a long run or a handoff save it as a non-secret checkpoint where profile `handoff_dir` points - `auto` is a scratch folder of this checkout that `git check-ignore -q` confirms is ignored, else the OS temp folder - update it at each transition, and name its path in the handoff.

   | Project and outcome | Machine, account, checkout, branch | Space, tab, terminal, turn | Last verified result | Next action, dependency or blocker |
   |---|---|---|---|---|
   | Owning project and requested milestone | Verified destination | Full address with its IDs | Evidence and time | Who acts, who checks back, when or on what trigger, and the proof that closes the task |

2. **Receipt.** An assignment counts once the actual agent, its checkout and its receipt of the task are read back from the live terminal. On uncertain delivery or a reconnection, inspect the original address and turn before resending or relaunching. A brief left unsent in the input field is submitted once, and only when the same agent is still idle on the same turn and the whole draft is the brief just sent; then confirm the new turn.
3. **Waiting.** Use the guide's wait commands, one at a time, and read the result after each. A timeout is a check-in. Startup idle, a lost connection and an exit prove no result. An approval or authentication request is surfaced to the operator, never answered here.
4. **Reconnect or recover.** Check the checkpoint against live IDs, branch, last turn and project evidence; a terminal number alone identifies nothing. When progress stops, send the same agent one focused correction for its last action. Replace a worker only after its old writer has stopped or handed off in writing; with no safe route, report what is missing.
5. **Dependent work.** Start it in the same run once its prerequisite is verified and it is authorized. A blocking decision is named exactly while independent work continues.
6. **Report** each task's location, verified progress, outstanding checks and blockers, keeping what a worker reported apart from what was observed here. A launch-only request ends at confirmed receipt; anything else is tracked to the requested milestone, an explicit stop or a blocker. A checkpoint wakes nobody: for a later follow-up name who resumes and when, confirmed by the scheduled run or the receiving agent, or say that nobody does.

## Delivery and rollout, when requested

Give the owning agent the requested `dev-deliver` scope. Check the pull requests, CI, merge commits and tag separately, and the published version and artifact against that commit. When a registry lags, retry the read and hold only the dependent steps.

For a rollout, inventory the consumers and their accounts, and send each owning agent the verified version, commit and migration scope. Check locks, plans, applied changes, session continuity, a repeat run and the live result before each agent retires its own temporary installers. Report deployment and repository state separately: a live fix can still have an open pull request.

## Verify

- Every dispatched task has a row whose address, checkout and receipt were read from the live terminal, or is reported as unconfirmed.
- Every result reported as done cites evidence read from the project - a commit, a check, an artifact - and not only the worker's message.
- A checkpoint saved inside the checkout passes `git check-ignore -q` and holds no credential.

## Scope / hand-off

- A continuation prompt for a fresh session on the same work - `dev-handoff`; delivering a task in this repository - `dev-deliver`; parallel tasks in worktrees of this repository - `dev-deliver-next`.
- Installing, updating or restarting Herdr, and provisioning machines - the operator.

## Constraints

- One writer per change. An external checkout is changed only by its owning agent: send that agent a brief, never a mutating command to its checkout.
- Never type into a terminal that shows a dialog or a draft this run did not write, and never force input past either.
- Interrupt only a turn the operator asked to interrupt, after confirming it is that turn. Leave sessions available; close only what the operator asked to close.
- Credentials and unrelated output stay out of briefs, checkpoints and reports.
