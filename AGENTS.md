# Project description

Define a map route and watch your progress along it.

Optimized for mobile as a navigation aid when traveling.

## Features

- **Build a route on the map.** User adds waypoints, gives optional descriptions.
- **Drive mode.** A focused fullscreen view with live progress, speed, ETA and upcoming waypoints.
- **Visual, audible and mobile system alerts** when nearing a waypoint.
- **Import, export and share** your routes. User can show a QR code to another person and it'll open the route in their phone.
- **Account optional.** Use this device only, or log in to store routes online.
- **Keep the device awake** in fullscreen drive mode, controlled from settings or the fullscreen panel.

# Code layout

* Typescript source in `src/*.ts`.
* CSS sources in css/
* Compile with `npm run build`.
* Generated browser bundle is `dist/app.js`.
* Test with `npm test` to build and execute the regression tests.

# Agent workflow

## Copilot Cloud Agent rules:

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
