# trippy
Define a map route and watch your progress along it.

## Build

Install development dependencies with `npm install --include=dev` (Node.js 20.9 or later),
then run `npm run build`. The generated browser bundle is `dist/app.js`; build
it after deploying the source before serving the app. Run `npm test` to build
and execute the regression tests.

Choose “Use this device only” to store trips in this browser without an account.
These trips do not sync and will be lost if browser storage is cleared. When
you log in, you can import them into your account.

In Drive mode, use the fullscreen button beside the trip name for a focused
view. Rotate the device to switch between the horizontal and vertical route
overviews; use the same button to return to the normal view.
On the horizontal overview, use the mouse wheel or pinch to zoom up to 500%,
and drag to pan while zoomed.
