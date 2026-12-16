# Agent workflow

- Branch rules
  - Start every agent work session branch from the `dev` branch, not `main` or another session branch.
  - Use branch names meaningful to the task, or tmp-#### if no context given.
  - If a session creates commits, end by merging back into `dev` branch, bumping the patch of the app version number.
  - Every version bump must add a short entry for the new version, describing the changes, at the top of `CHANGELOG.md`, in the same commit or merge as the bump.
  - If a session creates no commits, do not increment the version or merge its branch.
