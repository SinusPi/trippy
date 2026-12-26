# Changelog

Newest first. Every version bump in `package.json` must add an entry here.

## 1.0.16
- Flattened CSS source files into `css/`; the build still generates `dist/style.css`.

## 1.0.15
- Split CSS into maintainable source sections with a generated `dist/style.css` build artifact.

## 1.0.14
- Added mobile system waypoint alerts and an always-awake option for fullscreen drive mode, with settings and fullscreen-panel controls.

## 1.0.13
- Start in device-only mode unless an account can be restored, with a first-run tutorial and a Profile, Settings and About menu.

## 1.0.12
- Startup now shows a blank splash until the app loads, then either the login panel or a "Logging in…" dialog (auto-login, manual login, device-only). The main controls appear only once login completes; a failed login returns to the login panel.

## 1.0.11
- Alert when the next named waypoint is about a minute away while driving and getting closer: none, visual, audible or both (setting "Approaching waypoint alert").
- Fixed startup crash from a Settings/Storage import cycle.

## 1.0.10
- Settings dialog (☰ button) with a color scheme option: day, night or device default. Stored on the server, or on the device in device-only mode.
- Test suite exits non-zero on failure again (mock fixes).

## 1.0.9
- Share links unified on `#trip=VALUE`: a stored trip's id, or a self-contained encoded trip. Legacy `?trip=` links still work.
- Device-only users share a self-contained link/QR that works on any device.

## 1.0.8
- In-app sharing: opening `#trip=ID` copies that trip into the current user's trips (account or device-only).
- QR code and share link now point to that link; full text export is kept under "Copy text".
- New public `shared-trip` API action to read a trip by id.

## 1.0.7
- App description and feature list in the README.

## 1.0.6
- Modular TypeScript rewrite built with webpack (`src/` → `dist/app.js`).
- Imported trip names are rendered safely.

## 1.0.5
- Only the login panel is shown before authentication.
- Device-only mode: trips can be stored in the browser without an account.

## 1.0.4
- Horizontal metro zoom and panning.

## 1.0.3
- Horizontal metro line resizes with its container and shows distances in all spacing modes.

## 1.0.2
- Improved horizontal metro layout with smaller landscape margins.

## 1.0.1
- App version label in the UI and agent session workflow.

## 1.0.0
- Initial app: Edit and Drive modes on an OSM map, metro-line progress display (horizontal and vertical; proportional, even and smart spacing), GPS test mode, speed and ETA.
- Waypoint editing: names and descriptions, split segments, duplicate and reverse trips, undo/redo.
- Trip import/export via shareable URLs, compact encodings (v2, v3) and QR codes.
- Passwordless login with MySQL trip storage through a PHP API, cookie-remembered sessions and legacy local trip import.
- Fullscreen drive view and mobile drive layout.
- Node.js regression test suite.
