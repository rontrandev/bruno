# Git Commit & Push

Add the staging, commit, and push workflows listed on Bruno's pricing page to this fork. Use a local collection for the entry point and Git's configured identity, index, and remotes for repository operations. [Bruno pricing](https://www.usebruno.com/pricing)

## User flow

- Open **Git Changes** from the sidebar actions for a persistent, loaded collection. It works for a collection with no requests and for a collection nested in a repository. The dialog states that the operation covers the entire repository and shows its root and branch.
- Show staged and unstaged changes, including untracked files. Let the user stage selected changes and refresh the view. Keep the full staged list visible when the user enters a commit message. Commit the Git index with that message and show the resulting commit. Report errors in the dialog and preserve the message when commit fails.
- Make push a separate action and show its destination before the user clicks. Push the checked-out branch to its configured upstream. For a branch without an upstream, use `origin` if present, otherwise the sole configured remote, and establish tracking. Explain when no destination can be chosen. A failed push leaves the local commit available for retry.
- Show pending state and prevent double submission. Refresh after successful and failed mutations, and when the user requests a refresh. Keep Git errors actionable and redact credentials. The Git executable and its configured credentials are used for authentication.

## Boundaries and interfaces

Use the existing React menu and modal patterns, the preload `invoke` bridge, `ipc/git.js`, and the `simple-git` utilities. The renderer owns the commit draft, selection, and display state. The Git layer owns repository status, the index, and destination discovery.

- `get-git-changes({ collectionPath })` returns the root, branch, an optional push destination, staged and unstaged status rows, and reasons an action is unavailable. A review snapshot identifies the branch, HEAD, and staged contents so commit can detect stale state.
- `stage-git-changes({ collectionPath, paths })` stages user-selected entries from the current status. Resolve paths server side, use literal pathspecs after `--`, and stage both ends when a status row represents a rename. Use NUL-delimited status parsing or an equivalent reliable parser. Never auto-stage the whole worktree.
- `commit-git-changes({ collectionPath, message, review })` checks the snapshot, a non-blank message, a non-empty index, and a clean operation state before delegating to the existing commit helper. Reject conflict, merge, rebase, or other active multi-step state. Support the first commit on an unborn branch. Return the new commit ID.
- `push-git-changes({ collectionPath, destination })` recomputes the branch and destination and checks them against the displayed values. The renderer's destination is for comparison only. Use the exact fully qualified source and destination branch refs. Disable implicit tag following and reject or override mirror configuration. Reject detached or unborn HEAD. Leave Git's normal push checks enabled.

All handlers check the app window and the exact path of a currently loaded, persisted collection. Exclude scratch and transient watcher paths. Resolve the canonical worktree root freshly with Git and serialize mutations by that root. Git handles locks shared with external clients. Skip the existing push helper's same-name assumption when the tracking branch name differs. IPC accepts structured values and uses argument vectors for Git commands.

## Verification

- Exercise real temporary worktrees and a local bare remote using test-local Git identity. Assert that explicitly staged files enter the index, unrelated unstaged files stay out of the commit, and the exact new commit reaches the expected remote ref.
- Cover an initial commit, a non-origin upstream with a different branch name, a rejected non-fast-forward push that preserves the local commit, and stale or invalid mutation requests. Verify literal paths and rename handling where applicable.
- Cover the normal desktop menu-to-dialog flow against a local fixture. Use existing Playwright fixtures and behavioral assertions. Use a local bare remote for any test push.

## Design choice

Both candidate designs converged on the native Git index and separate push. An independent review favored explicit staging, fresh repository discovery, and excluding transient watchers. That design incorporates the second candidate's conflict checks and protections against implicit ref updates. A separate staging index would diverge from ordinary Git behavior. A combined stage-and-commit action would hide changes already staged outside Bruno. The sidebar actions supply an entry point before any request tab is open.
