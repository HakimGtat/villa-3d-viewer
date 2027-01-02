# How the viewer is put together

Plain HTML, CSS and ES modules, Three.js r170 vendored, no build step, no npm. Everything a visitor can change lives in one object, the **design**. Controls change the design; the design announces the change; the 3D view redraws. Nothing else holds a copy.

```
page controls (src/ui/) ──calls──▶ App / Design / Editor / Tour
        ▲                                   │
        └────────── events ◀────────────────┘──▶ 3D modules
```

## Pages

| Page | What it is |
| --- | --- |
| `index.html` | The front page: example homes and the request form. `src/front/main.js`, `src/requests/form.js` |
| `house.html` | The 3D viewer, for every house. `src/main.js`; the rest of this document |
| `renders.html` | The realistic pictures |
| `review.html` | Where the owner reads requests |
| `questions.html` | The owner's questionnaire, only on localhost |

The viewer used to be `index.html`. Links from then (`/#d=...`, `/?house=...`, `/?fresh`) are forwarded by a small script at the top of `index.html`, so **never remove it**. A house with an `example` entry in `src/houses.js` appears on the front page and as a choice in the form, without other changes.

## Files

| File | Job |
| --- | --- |
| `src/houses.js` | The houses the page can open, and which one the address asks for. See [new-house.md](new-house.md) |
| `src/main.js` | Start-up: load data, restore or open a shared design, start the app |
| `src/app.js` | `App`: view state, input routing, doors, room info, navigation. No page elements. |
| `src/design.js` | `Design`: the state, undo, saving, share links |
| `src/editor.js` | `Editor`: select, drag, snap, add, duplicate, remove furniture |
| `src/catalog.js` | `CATALOG`, `CATEGORIES`: what can be placed, with sizes |
| `src/furniture.js` | `buildFurniture`, `boundsOf`, `footprintOf`, `disposeFurniture`, `plant` |
| `src/furniture/` | How each piece is made: one file per family, plus `kit.js` (building blocks), `models.js` (GLB files), `surfaces.js` (materials) |
| `src/furnish.js` | Keeps furniture meshes in step with the design |
| `src/materials.js` | `FLOORS`, `PAINTS`, `STYLES`, `Materials` |
| `src/building.js` | Floors, labels and the shell, from the house's data file |
| `src/exterior.js` | The outside, from `outside` in the house's data file: plaster blocks, pitched roofs, window panels, canopies, terrace, steps, lamps and lines of light |
| `src/wet.js` | The wet street and paving, which mirror the house in the view from outside |
| `src/walls.js`, `src/batch.js` | Wall pieces with each room's own paint; merging many boxes into few meshes |
| `src/environment.js`, `src/sky.js` | `Environment`: sun, moon, sky photos, reflections and exposure for a given hour |
| `src/daylight.js`, `src/daylight-worker.js` | Daylight indoors, worked out in the background: bright by the windows, softer further in |
| `src/contact.js` | Soft shadows on the floor under furniture |
| `src/lamps.js`, `src/garden.js` | Evening lamp light, worked out on the plan so it stops at walls; garden wall and planting |
| `src/lawn.js` | Real blades of grass around whoever stands in the garden (not on phones, nor at lower picture quality) |
| `src/landscape.js` | Everything beyond: lawn, street, hedges, trees, hills and haze |
| `src/lift-handle.js` | The up and down arrows above a selected piece |
| `src/engine.js` | `Engine`: renderer, post-processing, `snapshot()` |
| `src/controls.js` | `Views`: orbit, walking, camera moves, `walkTo` |
| `src/pathfinding.js`, `src/joystick.js` | Finding a way round furniture; the touch walking pad |
| `src/tour.js` | `Tour`: the guided walk. Its rooms and texts are `tour` in the house's data file |
| `src/doors.js`, `src/measure.js`, `src/validate.js` | Doors, measuring, layout check |
| `src/ui/` | Every page control. Starts at `index.js`, `initUI(app)`. |

## The design

`app.design.state` = `{ name, style, time, heights, finishes, items }`. Read it freely, never write to it. Change it with `setName`, `setTime(hour)`, `setStyle(id)`, `setFinish(roomId, { floor?, wall? })` (`null` goes back to the style), `setHeight(key, metres | null)`, `resetHeights()`, `addItem`, `updateItem(id, patch)`, `removeItem`, `clearItems`, `resetItems`, `reset()`, `undo()`, `redo()`; read `canUndo`, `canRedo`, `isGuess(key)`, `heights()`. Wrap a gesture such as a slider drag in `begin()` and `commit()` so it is one undo step; `cancel()` puts it back. It fires `change` with `detail.kind`: `name | time | style | finishes | heights | items | history | all`.

- An item is `{ id, type, x, y, rot, floor, w?, d?, color? }` in plan metres. `rot` is degrees, 0 faces plan -y. `x, y` is the centre.
- Original pieces have ids like `sofa@5.25,5.4`. Finish ids, style ids and furniture types end up in share links, so **never rename or remove one**; adding is fine.
- `roomId(room)` from `design.js` names a room.
- Share links are untrusted input: `unpack()` checks everything. Show names with `textContent`, never `innerHTML`.

## App

State: `tool` (`look | design | measure`), `walking`, `cinematic`, `labelsOn`, `overlayOn`, `roofOn`, `cut`, `fov`, `currentRoom`, `anyDoorOpen`, `sharedName` (set when opened from a share link, else null; that design is not saved until `design.persist = true`).
Calls: `setTool`, `setCinematic`, `setLabels`, `setOverlay`, `setRoof(on)` (from outside with the roof on; anything that looks into the rooms takes it off), `setCut(m)`, `setFov(deg)`, `setAllDoors(open)`, `goToRoom(room)`, `goTo(x, y)`, `enterWalkDefault()`, `views.exitWalk()`, `views.resetView()`, `measure.clear()`, `roomInfo(room)`, `shareLink()` (async, returns the address), `engine.snapshot()` (async, PNG blob), `engine.setQuality('auto' | 'high' | 'low')`, `validate()`.
Events: `change`; `frame` (every frame); `room` (room or null); `hover` (`{ title, text, x, y }` or null); `prompt` (text or null, the walking door prompt); `notice` (short message); `groundtap` (`{ room, x, y }`, a tap on the floor while walking).

## Editor

`selected`, `item`, `select(id | null)`, `add(type)` (finds a free spot), `dragIn(type, pointerEvent)` (call while the pointer is down, to drag from the catalogue), `rotate(deg)`, `duplicate()`, `remove()`, `restyle({ w?, d?, color? })`. Fires `change`. A dragged piece is always at a spot where `fits()` is true: `settle()` slides it along walls and furniture, and it waits where it is when the pointer has no free spot near it.

`app.designView` is `'above'` (straight down, dragging the floor slides the view), `'3d'` (tilted, dragging turns it) or `'walk'` (on foot). An item's optional `lift` is its height in metres above where it normally rests; `src/lift-handle.js` draws the arrows that change it; change it with `app.setDesignView(view)`.

## Tour

`playing`, `index`, `stops` (`[{ title, text }]`), `start()`, `stop()`, `next()`, `prev()`. Fires `change`. `update(dt)` runs every frame.

## Finishes and catalogue

- `FLOORS[id] = { name, swatch, outdoor? }`, `swatch` is any CSS background. Skip `outdoor` ones in pickers.
- `PAINTS[id] = { name, color }`. `STYLES[id] = { name, blurb, swatch: [3 colours] }`, plus what it paints. `furniture` is a palette: `applyStyle()` hands it to `dressFurniture()` in `src/furniture/surfaces.js`, which recolours the shared furniture materials, so changing style rebuilds nothing.
- `CATALOG[type] = { name, category, w, d, h, sizes?, tint?, wall?, loose?, rests?, top?, hangs?, model?, thumb? }`, explained at the top of `src/catalog.js`. `thumb` is an image path, if there is one. `CATEGORIES = [{ id, name }]`.

## Checking your work

Open `http://localhost:8000/house.html?fresh` (starts from the default design and saves nothing). `app.validate()` returns `[]`: the default layout must pass, a visitor's own design may not. `tools/thumbnails.html` redraws the catalogue pictures. The browser pane may not animate; drive it with `app.scene.updateMatrixWorld(true); app.tick(0.05); app.engine.render()`.

## Publishing

Cloudflare publishes `main` after every change, and gives each pull request a preview address. `wrangler.jsonc` holds the settings. `.assetsignore` leaves out everything except the files a visitor needs, so **a new top-level folder or page has to be added there**, or it works locally and is missing online. The questionnaire, `tools/` and the documents are left out. Cloudflare drops `.html` from addresses (`/renders.html` opens as `/renders`). All paths in the code are relative, so the site also works in a subfolder of another host.

## The questionnaire

`questions.html` asks for what the drawing leaves out. It works as a page of its own and shares only the styles and `src/ui/dom.js`. `src/ui/questionnaire.js` shows it in a window over the house: from the Questionnaire button, and by itself the first time a new drawing is found in `plans/`. It only appears on localhost, so visitors to the website never see it. The questions are in `src/questions/questions.js`. `serve.py` saves the answers in `plans/answers.json` (git-ignored, because it can hold the plot's location) as `{ "W1.sill": "0.90", ... }`. The villa does not read that file: answers are copied into `data/house.json` by hand.

## Requests

The form on `index.html` lets people send a floor plan, and `review.html` lets the owner approve or decline. They share only the styles, `src/houses.js` and `src/ui/dom.js` with the viewer. [requests.md](requests.md) explains them, the storage, and how to open them.

## The realistic pictures

These are made on the owner's computer with Blender, not in the browser. Blender and everything it needs live in `.blender/` (git-ignored). `tools/render/` holds the scripts:

| File | Job |
| --- | --- |
| `shell.js` | Opens the page and writes a house, exactly as it looks, to `.blender/shell-<house>.json` |
| `outside.py` | Pictures of any house: the outside with rough plaster, grass, planting, lamps and sky, and with `--room` its rooms. Cameras are `pictures` in the house's data file. Uses only files from this repository |
| `scenes.py` | The surroundings and light of a house's pictures, and the wall art, sofa and rug of its rooms. Each house has its own scene, so that no two look alike |
| `villa.py` | The older outside design, with split stone and cedar. No picture on the site comes from it now |
| `kit.py` | Building blocks for `villa.py`: solids, materials, lights, plants |
| `fetch.py` | Downloads the full-detail plants, surfaces and skies for `villa.py` (CC0, Poly Haven) |
| `rooms.py` | The six room pictures: puts the furniture in each room, sets the camera, and makes a picture |
| `room_shell.py` | The empty rooms from `data/house.json`: walls, windows, doors, floors and daylight |
| `room_things.py` | The furniture of the room pictures, one function per piece |
| `room_soft.py` | Makes the cushions, bedding and curtains once, by simulating cloth |
| `room_kit.py` | Building blocks for the room files: materials, rounded solids, scanned models. Surfaces that `room_fetch.py` has not downloaded are replaced by the page's own |
| `furnish.py` | Puts furniture of the same quality into the rooms of any other house, where the house's data file has it. `outside.py --room` uses it |
| `room_fetch.py` | Downloads what the rooms need (CC0, listed in `ROOMS_CREDITS.md`) |
| `export.js`, `receive.py` | Send the web page's furniture to `.blender/furniture.glb`. Only the older room views in `villa.py` used it; the current pictures don't |
| `thumbs.py` | Makes the small pictures in each `thumbs/` folder of `renders/` |

Walls, doors and windows sit where the drawing has them. The outside pictures show the page's own house and furniture, so run `shell.js` again after a change. The villa's black and white interiors are written in `rooms.py`; their furniture is made for the pictures. The ceiling height and the windows come from `data/house.json`.

`docs/picture-brief.md` says what makes such a picture look like a photo, with sources, and gives each room its colours, furniture and camera. Read it before making new ones.

`outside.py --house villa --view front|corner|porch|terrace|garden --time day|sunset|night` makes one outside picture (with the full trees that `room_fetch.py` downloads, or lighter ones without them), and `rooms.py --room <room> --samples 1024 --out renders/<room>-day.jpg` one room. Both also run with plain Python after `pip install bpy OpenImageIO`; a computer with 16 GB of memory can make one room at a time. The full commands are at the top of each file. Run `thumbs.py` afterwards, then check that the texts in `views.js` still match. `renders.html` shows them, with `src/renders/main.js` (the tour) and `src/renders/views.js` (an album for each house; `renders.html?house=<id>` opens one). It shares only styles with the villa. `tools/sky.py`, `tools/trees.py`, `tools/surfaces.py` and `tools/weave.py` make the sky photos, the light trees, some of the surfaces and the wicker of the web page.
