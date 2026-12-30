# Villa in 3D

Walk through a villa in your browser, then make it your own: move the furniture, change the style, set the time of day and send a friend the result as a link. The house is built to scale from the architect's drawing.

The original PDF is not in this repository because its title block has personal contact details. `plans/ground_floor.png` is a crop of just the lot, used by the "Architect's drawing" view.

## Opening it

1. Double-click **`run.bat`**. Your browser opens at http://localhost:8000.
2. Leave the black server window open while you use it. Close it when you're done.

This needs [Python](https://www.python.org/downloads/) installed. Opening `index.html` directly won't work, because the page loads its data from the local server.

To share it with friends, send them https://3dfloorplans.kimo-g.workers.dev/. Every change to `main` is published there by Cloudflare, and every pull request gets a preview address. `wrangler.jsonc` holds the settings and `.assetsignore` says which files are published. A link copied from `localhost` only opens on your own computer.

## What you can do

- **Overview:** the house from above with the roof off. Drag to turn it, scroll or pinch to zoom, double-click a room to step inside.
- **Walk:** first person at eye height. On a phone, use the round pad. You can also tap the floor or pick a room, and you'll walk there, opening doors on the way.
- **Tour:** a guided walk of about two minutes through the main rooms.
- **Design:** arrange the house from straight above, like a floor plan, in 3D, or while walking through it. Pieces can also be raised and lowered. There are 77 pieces of furniture, seven styles, and floors and wall colours for each room. Pieces line up with walls, and everything can be undone.
- **Time of day:** from dawn to night, with the lamps coming on in the evening.
- **Share:** name your home, copy a link or save a picture. The design is stored inside the link itself, not online.
- **Pictures:** realistic pictures of the outside by day, at sunset and at night, and of six rooms, on their own page (`renders.html`).
- **Ask for your own home:** a form for requests, with a private page where the owner accepts or declines them. It is closed until storage is connected: see [docs/requests.md](docs/requests.md).
- **View:** the house from outside with its roof on, room names, the architect's drawing, measuring, doors, wall height and ceiling heights.

Press **?** in the page for all the keys and gestures.

Your design is saved in your browser. A friend's link opens as a visit and never replaces your own design unless you choose "Make it mine".

## What's real and what's a guess

- **From the drawing:** walls, doors, windows, room shapes and room sizes.
- **Guesses:** all heights (ceiling 2.4 m, doors 2.0 m, window sills and tops), because the drawing doesn't give them. Change them under **View**. The sun's direction is also a guess, as is everything in the garden.
- **Placeholders:** all the furniture and finishes. The drawing shows only a small rug in the women's salon (1.8 × 1.0 m). The rug there now is larger.
- **Our own design:** the outside (stone, cedar, roofs, garden) and the black and white rooms, in the 3D villa and in the realistic pictures, plus the terrace in the pictures. The furniture in the pictures is not the furniture in the 3D villa, and the pictures don't change with your design.

## How it's made

Plain HTML, CSS and JavaScript with [Three.js](https://threejs.org), with no build step. [docs/architecture.md](docs/architecture.md) explains the code, and the house itself is in `data/house.json`.

Furniture models and textures are from [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com), all CC0. Details are in the credits files: [furniture](models/CREDITS.md), [surfaces](textures/CREDITS.md), [plants](plants/CREDITS.md), [sky](sky/CREDITS.md) and [font](fonts/CREDITS.md).
