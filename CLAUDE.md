# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A browser 3D viewer for one floor of a villa, built 1:1 from the architect's PDF (`plans/plan1.pdf`, a 1:100 vector drawing). The PDF is git-ignored and must never be committed: its title block has personal contact details. The repo is public. Plain HTML, CSS and ES modules with Three.js r170 vendored in `vendor/three/`. There is no build step, no package manager, no linter and no test suite.

## Running

```bash
python serve.py
```

This serves the project at http://localhost:8000 with `Cache-Control: no-store`. Use it rather than `python -m http.server`: the plain server lets browsers cache the ES modules, so edits silently fail to show up. `run.bat` starts `serve.py` and opens the browser; `.claude/launch.json` has the same command for the browser pane.

The page must be served over HTTP, not opened as a file, because it `fetch`es `data/house.json`. The import map in `index.html` maps the bare `three` specifier that the `vendor/three/jsm/` add-ons import. Source files import Three by relative path.

## Data model: `data/house.json` drives everything

All geometry is generated from this file, so layout corrections are data edits, not code changes.

- **Coordinates:** plan metres. Plan x maps to world x, plan y maps to world **-z**, height is world y. The site is 19.4 (x) by 25.6 (y). The sheet is drawn rotated, so plan x runs *down* the PDF page and plan y runs *across* it.
- **Walls** are axis-aligned rectangles `r: [x0, x1, y0, y1]`. The longer side is the wall's run. `open[]` positions doors, windows and arches by `from`/`to` along that run. Doors take `hinge` (`"from"`/`"to"`) and `swing` (±1 across the wall). `type: "double"` makes a door pair. Windows marked `small: true` use the small-window sill setting.
- **Rooms** are unions of rectangles. `label` is the text shown in 3D; `name` is used in the room list and hover card when labels repeat (for example W.C). Rooms sharing an `open` value are one open-plan space for hover and area. Room rectangles must not overlap each other, or floors z-fight and areas come out wrong.
- **Heights are not in the data.** Ceiling, door and window heights come from `defaults` as guesses and can be overridden in the UI (see `settings.js`).
- **Furniture** items are `{type, x, y, rot, w?, d?}`. `rot` is in degrees and `0` faces plan -y. Each item's identity key is `` `${type}@${x},${y}` ``, which is what removed-furniture persistence stores, so moving an item in the data un-removes it.
- **`keepClear`** lists rectangles that the layout check requires to stay free of furniture.

## Architecture (`src/`)

- **`main.js`, the `App` class:** owns the scene, renderer, post-processing (GTAO), state, the frame loop (`tick`) and all raycasting: door aiming, furniture picking, hover, measuring. It also merges solids into `views.colliders` through `refreshSolids()`.
- **`building.js`:** `buildFloor()` builds the parts that never change: floors, labels, furniture and footprints. `buildShell()` builds everything that depends on heights (walls, openings, doors, ceilings, colliders) and is re-run whenever a setting or the dollhouse wall-cut slider changes. It disposes the old geometry and carries door open state across rebuilds by door id.
- **`doors.js`:** each door is a hinge pivot with a `t`/`target` animation. A door counts as solid while it is less than 80% open.
- **`controls.js`, the `Views` class:** the dollhouse orbit (OrbitControls), the walkthrough (WASD plus drag-look), and camera tweens between them. Collision is a circle against plan rectangles. It emits `tap`, `escape` and `modechange` events.
- **`validate.js`:** the layout check. `app.validate()` flood-fills from `floor.start` with 0.6 m clearance and checks door swings, window blocking, `keepClear` and overlaps. It also runs on load and logs a console warning if anything fails. **Run it after any furniture or wall edit; it must return `[]`.**
- **Other modules:** `settings.js` (persisted values in `localStorage` under `villa.settings`, plus clamping), `ui.js` (DOM wiring), `minimap.js`, `measure.js`, `furniture.js` (furniture builders made from simple shapes, each facing local +Z).

## Verifying changes

There are no automated tests. Check in the browser:
- In the console, `app.validate()` must return `[]`.
- `window.app` exposes the whole app for scripted checks.
- The browser pane often produces no animation frames, so drive the loop by hand: `app.scene.updateMatrixWorld(true); app.tick(0.05)`. Raycasts read stale object transforms otherwise.
- Use the in-app **Plan overlay** toggle to compare walls against the drawing. The drawing's scale is 24.72 PDF points per metre, with the lot origin at page point (103.7, 263.6). `plans/ground_floor.png` is the overlay image, cropped to the lot.
