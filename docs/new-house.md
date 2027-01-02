# Adding another house

A new house is one traced floor plan, which a tool can draft from a PDF. A script furnishes it, draws its outside, writes its tour and places its picture cameras. The farmhouse (`house.html?house=farmhouse`) was made this way; the villa's own file, `data/house.json`, is written by hand and the script never touches it.

1. **Trace the plan** in `tools/house/plans/<id>.json` (see below). From a PDF, start with a draft (see "Drafting from a PDF").
2. **Build it:** `node tools/house/build.mjs <id>` writes `data/<id>.json`. It stops with a message if a room is open to the outside, if two rooms run into each other, or if the layout breaks a rule of the page's layout check.
3. **List it** in `src/houses.js`. With an `example` (a name, a line of text and a 1200 × 675 picture in `renders/front-page/`) it also appears on the front page. Without one it only opens by its address. Add it only if its owner said yes to being shown.
4. **Compare it with the drawing:** open `http://localhost:8000/house.html?fresh&house=<id>` and use **View > Architect's drawing**. `app.validate()` must return `[]`.
5. **Make pictures:**

```bash
node tools/render/shell.js <id>
python tools/render/room_soft.py                 # once: cushions, bedding and curtains, about 15 minutes
python tools/render/outside.py --house <id> --view front --time day --samples 20 --width 720   # a quick look first
python tools/render/outside.py --house <id> --room "Kitchen" --time day
```

   Hakim's order for every house: four outside views, as good as they can be, then living rooms, kitchens and bedrooms. Compare each picture with the villa's in `renders/` before using it. Then put them beside the pictures of all other houses: no two may share a place, light, camera angle, wall art or sofa while there are only a few houses. Outside, 40 samples are enough (4 to 5 minutes each); rooms need about 48 (some 10 minutes each). Save them with `--out renders/<id>`, run `thumbs.py`, add an album in `src/renders/views.js`, and set `renders: true` in `src/houses.js`.

`scenes.py` holds each scene's road, times of day, light, and the wall art, sofa and rug of its rooms. When `build.mjs` says that a scene is taken, add a new one there, with its cameras in `pictures` in `tools/house/outside.mjs`. `--time` is a time of day the scene has; give the four outside views different ones.

`--view` is `front`, `corner`, `side`, `porch` or `garden`. `--room` is any room the tour visits. Run one at a time: two can fill 16 GB of memory.

The repository and the site are public. Use a drawing only if its licence allows that, note the source in `source`, and keep names, addresses and phone numbers out of the picture of the plan.

## Drafting from a PDF

```bash
pip install numpy scipy pillow pdfplumber      # and poppler, for pdftoppm
python tools/house/draft.py plan.pdf --id cottage --page 2
```

It writes the traced plan and the picture of the plan, and `.blender/<id>-check.png`, which shows what it understood in colour over the drawing: walls red, doors green, windows blue, archways orange, dividers purple. It also lists what it was not sure of. Look at the picture and go through the list, correct the traced plan by hand, then build. Fill in `source` and `about`, and pick a `style`, a `roof` and a `look`.

- It knows walls that are filled, hatched or drawn as two lines. The scale comes from the dimensions, and the names of rooms from the text, in English or Arabic.
- Pass `--turn` if the street does not end up at the bottom, and `--scale` if the dimensions cannot be read.
- A scan or a photo works less well: save it as a picture, straight and cropped to the plan, and pass `--wide`, the metres across the house. It finds thick dark walls, but no room names, and misses thin walls.
- It does not see that a glass door is a door and not a window, and it skips furniture, stairs, porches and everything outside the house.

A plan somebody sent in is private. Work on it outside the repository with `--out`, and add it here only when its owner has agreed to that.

## Tracing a plan

Count in the drawing's own unit, from its own corner, with x to the right and y up. The street is below the drawing, at low y; turn a plan round if its front door looks elsewhere. `tools/house/plans/farmhouse.json` is a full example.

| Field | Meaning |
| --- | --- |
| `name`, `about`, `source` | The name in the page, the welcome text, and where the drawing is from |
| `style` | The style the house opens in, an id from `STYLES` in `src/materials.js`. Without it, the villa's |
| `scene` | Where and in what light its pictures are taken, from `tools/render/scenes.py`: `rain` (the villa's wet street, without it) or `country` (a gravel lane, a white fence and a meadow). Each house needs another one: see below |
| `roof` | `kind` is `flat` (the default), `gable` (two slopes) or `hip` (four slopes), with `pitch` in degrees and `eave`, how far it reaches past the walls. A pitched roof covers the porches too. A house whose outline needs more than two gables gets a hip roof instead |
| `look` | The outside: `walls` is `siding`, `brick` or `rubble` (plaster without it), `cover` is `shingle`, `claytile` or `seam`. `color` for the walls, `roof` for the cover and `trim` for window frames and posts are colours, and optional. Give every new house its own, so that they do not all look like the villa |
| `unit` | Metres in one unit of the drawing |
| `site`, `origin` | The plot in metres, and where the drawing's corner lies on it. Leave about 7 m to the street |
| `ground` | The height of the garden, counted from the floor indoors |
| `defaults` | Heights in metres, as in `data/house.json` |
| `drawing` | The picture of the plan, and what it covers: `[left, right, bottom, top]` in units |
| `walls` | The middle line: `x` or `y`, `from`, `to`. `outer` walls are 20 cm thick, others 10 cm, or give `thick` in metres. `open` is as in `data/house.json`. One door has `front` |
| `dividers` | Lines without a wall where an open space changes its name |
| `rooms` | `label` or `name`, `use`, and one point inside, `at`. `tall` raises a flat roof over it, in metres |
| `porches` | Covered places outside, `[x0, x1, y0, y1]` between the middle lines of the walls |

`use` is `living`, `dining`, `kitchen`, `bedroom`, `bath`, `utility`, `hall` or `store`. Other rooms stay empty.

## How it works

| File in `tools/house/` | Job |
| --- | --- |
| `draft.py` | A PDF or a picture to a first draft of the traced plan |
| `plan.mjs` | Lines to walls, and points to rooms: each room fills the space up to the walls round it |
| `recipes.mjs` | What goes into each kind of room, the best set first, and the spacing rules |
| `arrange.mjs` | Tries each set along every wall and keeps the best place that breaks no rule and leaves room to walk |
| `rules.mjs` | Loads the page's own layout check, so both always agree |
| `outside.mjs` | Roofs, porch slabs, steps, path, planting and cameras |
| `tour.mjs` | What the tour says |

Rooms are kept open on purpose. `SPACE` in `recipes.mjs` holds the distances designers work with: a 90 cm walkway between all the doors of a room, 45 cm from sofa to table, at least 60 cm beside a bed and 107 cm in front of kitchen worktops. `FILL` is the most of each kind of room's floor that furniture may cover. Where a plan has a narrower spot of its own, the walkway is as wide as the empty room allows.

To change a house, change its traced plan or the recipes and build it again. Changes made by hand in `data/<id>.json` are lost. Building again can move furniture, and a piece's place is part of its id, so once people have shared links to a house, its old links lose what they did to the pieces that moved.

## What it does not do

- A draft from a PDF still has to be checked against the drawing.
- It knows one storey and walls at right angles.
- `tools/render/furnish.py` knows the pieces in its `PIECES`. Any other piece appears in the pictures as the page shows it, which is simpler.
