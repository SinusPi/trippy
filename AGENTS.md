# Agent workflow

## Copilot Cloud rules:

- Branch rules
  - Before first push: If work branch is a random "adjective-noun", rename it to be meaningful to the task, or branch-#### (random digits) if no context yet.
  - When finishing work, if commits were made and code changed:
    - bump patch version number, 
    - add a short description of the changes, at the top of `CHANGELOG.md`, in the same commit or merge as the bump.

- Session startup
  - Do not initialize Playwright at session start. Initialize it only when actually debugging the app.

## General rules:

- User interaction
  - If a request is unclear, ask the user before proceeding. Minimise assumptions. 

- Git
  - Stage only files edited, explicitly. Never use `git add -A` or `git add .`.
