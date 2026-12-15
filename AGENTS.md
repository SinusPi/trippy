# Agent workflow

- Start every session branch from the latest `dev` branch, not `main` or another session branch.
- If a session creates commits, end it by merging its branch back into `dev`. Increment the patch component of the version in `package.json` once for that session, based on the latest version in `dev`, and include the increment in the merge. The initial version is `1.0.0`.
- Every version bump must add a short entry for the new version, describing the changes, at the top of `CHANGELOG.md`, in the same commit or merge as the bump.
- If a session creates no commits, do not increment the version or merge its branch.
