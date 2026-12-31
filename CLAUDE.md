# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A browser 3D villa that friends can tour, restyle, furnish and share by link. The house is built 1:1 from the architect's PDF (`plans/plan1.pdf`, a 1:100 vector drawing). The PDF is git-ignored and must never be committed: its title block has personal contact details. The repo is public. Plain HTML, CSS and ES modules with Three.js r170 vendored in `vendor/three/`. There is no build step, no package manager, no linter and no test suite.

Read `docs/architecture.md` for the modules and how they talk to each other. `DECISIONS.md` lists the design choices Hakim can still change.

## Running

```bash
python serve.py
```

This serves the project at http://localhost:8000 with `Cache-Control: no-store`. Use it rather than `python -m http.server`: the plain server lets browsers cache the ES modules, so edits silently fail to show up. `run.bat` starts `serve.py` and opens the browser; `.claude/launch.json` has the same command for the browser pane.

The page must be served over HTTP, not opened as a file, because it `fetch`es `data/house.json`. The import map in `index.html` maps the bare `three` specifier that the `vendor/three/jsm/` add-ons import. Source files import Three by relative path.

## Data model: `data/house.json` drives everything

The house and its starting furniture are generated from this file, so layout corrections are data edits, not code changes. What a visitor changes lives in the design (`src/design.js`), never here.

- **Coordinates:** plan metres. Plan x maps to world x, plan y maps to world **-z**, height is world y. The site is 19.4 (x) by 25.6 (y). The sheet is drawn rotated, so plan x runs *down* the PDF page and plan y runs *across* it.
- **Walls** are axis-aligned rectangles `r: [x0, x1, y0, y1]`. The longer side is the wall's run. `open[]` positions doors, windows and arches by `from`/`to` along that run. Doors take `hinge` (`"from"`/`"to"`) and `swing` (±1 across the wall). `type: "double"` makes a door pair. Windows marked `small: true` use the small-window sill setting.
- **Rooms** are unions of rectangles. `label` is the text shown in 3D; `name` is used in the room list and hover card when labels repeat (for example W.C). Rooms sharing an `open` value are one open-plan space for hover and area. Room rectangles must not overlap each other, or floors z-fight and areas come out wrong.
- **Heights** come from the architect's elevations: `defaults` for the whole house, `sill` and `head` on an opening that differs. Only the inner doors are a guess. A visitor can change them in the page (`HEIGHTS` in `src/design.js`).
- **`outside`** describes the architect's exterior for `src/exterior.js` and `tools/render/outside.py`. Its heights count from the floor indoors; the ground is at `ground` (-0.45).
- **Furniture** items are `{type, x, y, rot, w?, d?}`. `rot` is in degrees and `0` faces plan -y. Types come from `src/catalog.js`. An item's id is `` `${type}@${x},${y}` ``, and share links and saved designs refer to it, so moving or retyping a piece here makes older designs forget what they did to it.
- **`keepClear`** lists rectangles that the layout check requires to stay free of furniture.

## Rules that are easy to break

- **The design is the only source of truth.** Change it through `Design` methods, never by editing meshes or `design.state`.
- **`src/app.js` and the 3D modules never touch page elements;** `src/ui/` owns the page and listens to events.
- **Ids are forever.** Furniture types, style, floor and paint ids are inside share links. Add, never rename or remove.
- **Share links are untrusted.** Everything goes through `Design.unpack()`. Show names with `textContent`.
- **Requests are private and untrusted.** No secrets in the repo: `src/requests/config.js` may only hold the public Firebase values. Limits live in both `src/requests/fields.js` and `firebase/firestore.rules`; change them together. See `docs/requests.md`.
- **Assets must be CC0** (fonts: an open licence), stored locally and listed in the `CREDITS.md` beside them.
- **`assets/`, `lessons/` and `reference/` are git-ignored** private study notes. Site files go in `renders/`, `models/`, `textures/`, `plants/`, `sky/`, `icons/` and `fonts/`.
- **Run `app.validate()` after any change to `data/house.json`;** on the default design it must return `[]`.
- **Cloudflare publishes only what `.assetsignore` lets through.** Add new top-level folders and pages there. Keep paths relative, never starting with `/`.

## Verifying changes

There are no automated tests. Check in the browser:
- Open `http://localhost:8000/?fresh`: it starts from the default design and never touches the saved one. In the console, `app.validate()` must return `[]`.
- `window.app` exposes the whole app for scripted checks.
- The browser pane often produces no animation frames, so drive the loop by hand: `app.scene.updateMatrixWorld(true); app.tick(0.05); app.engine.render()`. Raycasts read stale object transforms otherwise.
- **View > From outside, with the roof** shows the finished house. The overview and the design view keep the roof off.
- Use **View > Architect's drawing** in the app to compare walls against the drawing. The drawing's scale is 24.72 PDF points per metre, with the lot origin at page point (103.7, 263.6). `plans/ground_floor.png` is the overlay image, cropped to the lot.
