---
name: spec-close
description: "Confirms a merged spec actually shipped - PR merged, steps ticked, docs reconciled - then archives it per the project's convention."
argument-hint: "<spec folder or slug>"
agent: spec-architect
context: fork
background: false
---

# Close a Spec

Post-merge bookkeeping: confirm a shipped spec is really done and retire it, so the queue and the docs reflect reality. Runs after the owner accepts and `git-merge-pr` lands the change. `spec-execute-next` invokes this in its reset for merged specs; it also runs standalone.

## Steps

1. Confirm this spec's pull request is merged (`gh pr view <pr> --json state,mergedAt,mergeCommit,baseRefName`). Work from the updated target containing that merge. Resolve the key with `spec.mjs resolve` (`spec-validate`). Require `spec.mjs status <spec>` to read `completed`. Stop on any mismatch.
2. Check the merged feature docs, durable rules and decisions against `spec-execute` Phase D. An already archived spec with reconciled docs is closed. Report its path and stop.
3. When profile `spec_archive_skill` names a project skill, hand it the key, resolved path, merged pull request, merge commit and any missing reconciliation. That skill owns all post-merge writes, including the archive destination and any follow-up branch. If unavailable, report the pending hand-off. Skip the default writes below.
4. With profile `spec_archive: move`, closing only confirms: the delivering pull request moved the spec (`spec-execute` Phase D). A spec still in its active root, or a doc left unreconciled, is reported as the pending action for the next change (`spec.mjs archive <spec>` for the move), never written on the base. Skip the writes below.
5. Otherwise follow the existing project convention. Reconcile missing docs through `spec-document`. In autonomous mode record `status: completed` and the date. In supervised mode the ticks suffice. Keep the spec where it is by default. Follow a project's existing move or retention policy where one exists. Use the project's permitted delivery path for any writes.
6. Report the resulting path and any pending hand-off. For a move, confirm the archive path resolves by the same key. With dated keys, group by the key date per `spec-discipline`.

## Verify

- The merged change includes all work steps and its docs reflect the shipped behavior. Closure reports a verified result or a pending action. A configured project skill is the sole writer after merge.

## Scope / hand-off

- Merging the PR - `git-merge-pr` (owner accept first). Resuming an unfinished spec - `spec-continue`.

## Constraints
- Never push to or recreate the reviewed branch after merge.
- Never close without a merged PR and fully-ticked work steps - that is the definition of done.
- The feature doc, not the spec, is the durable record; closing confirms the behavior moved there.
