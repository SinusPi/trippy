# trippy
Define a map route and watch your progress along it.

*A map shows you where you are. Trippy shows you where you are on your journey.*

Trippy turns a map route into a live progress tracker. Drop in your waypoints,
name the stops that matter, and see how far you've come, how far you have left,
and when you'll get there.

## Features
- **Build a route on the map.** Add and name waypoints; unnamed ones stay out of the way.
- **Limits.** Up to 20 routes per user and 100 waypoints per route.
- **Drive mode.** A focused fullscreen view with live progress, speed and ETA.
- **Metro-style overview.** Your trip as a transit-line diagram, horizontal or
  vertical (rotate your device to switch), with proportional, even or smart spacing.
- **Distance to every stop**, and "● here" when you arrive.
- **Import and export** your trips.
- **Waypoint alerts.** Choose visual, audible or mobile system alerts when approaching a named stop.
- **Keep the screen awake** during fullscreen drive mode, with an in-app setting and quick toggle.
- **Account optional.** Log in, or use this device only and import later.

## Use cases
- Road trips: how far to the next campsite, diner or fuel stop.
- Cycling, hiking and running: progress from checkpoint to finish.
- Multi-stop drives and delivery runs with ETA and speed in view.
- Co-pilots and passengers: "are we there yet?" at a glance.
- Events and convoys: one route with named checkpoints.

## Build

Install development dependencies with `npm install --include=dev` (Node.js 20.9 or later),
then run `npm run build`. The generated browser bundle is `dist/app.js`; build
it after deploying the source before serving the app. Run `npm test` to build
and execute the regression tests.

The CSS source is split by responsibility directly in `css/`. Run
`npm run build:css` to concatenate those files into the generated
`dist/style.css`, which `index.html` serves. `dist/` also contains the generated
JavaScript bundle and is ignored by Git. `npm run build` runs webpack first,
then the CSS concatenation; `npm run build:js` runs only webpack.

Trippy starts in device-only mode unless it can restore your account. Device-only
trips do not sync and will be lost if browser storage is cleared. Log in from
Menu → Profile to import them into your account. Revisit the tutorial from
Menu → About.

In Drive mode, use the fullscreen button beside the trip name for a focused
view. Rotate the device to switch between the horizontal and vertical route
overviews; use the same button to return to the normal view.
On the horizontal overview, use the mouse wheel or pinch to zoom up to 500%,
and drag to pan while zoomed.

System waypoint alerts require notification permission and a secure connection.
On iPhone or iPad, add Trippy to the Home Screen to enable web-app notifications.
Keeping the screen awake requires browser Screen Wake Lock support and is only
active during fullscreen drive mode.
