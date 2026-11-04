# Villa 3D Floor Plan

A walkable 3D model of the villa's ground floor, built to scale from the architect's drawing. It runs in your web browser.

The original PDF is not in this repository because its title block has personal contact details. `plans/ground_floor.png` is a crop of just the lot, used by the Plan overlay.

On a phone, the dollhouse view works with touch (drag, pinch, tap doors). The walkthrough needs a keyboard to walk, so on touch screens you move by picking a room from the list.

## Opening it

1. Double-click **`run.bat`**. Your browser opens at http://localhost:8000.
2. Leave the black server window open while you use the viewer. Close it when you're done.

This needs [Python](https://www.python.org/downloads/) installed. Opening `index.html` directly won't work, because the model loads its data from the local server.

## Two ways to look

- **Dollhouse:** an overview with the roof off. Drag to orbit, scroll to zoom. Hover a room to see its size and area, and double-click a room to walk into it.
- **Walkthrough:** first person at eye height. Click **Walk through**, or use the room list or the mini-map.

## Controls

| Action | How |
| --- | --- |
| Move | W A S D or the arrow keys |
| Look around | Drag with the mouse |
| Open or close a door | Look at it and press **E**, or click it. Doors can be clicked in the dollhouse too. |
| Remove a piece of furniture | Aim at it (or hover it in the dollhouse) and press **F** twice |
| Bring removed furniture back | **Restore furniture** button |
| Cinematic view | **C** or the **Cinematic** button hides all the controls. On a touch screen, tap to bring them back. |
| Back out | **Esc**: leaves cinematic view, cancels a measurement, or exits the walkthrough |

The bottom slider changes with the view. In the walkthrough it sets the field of view (50° to 120°). In the dollhouse it lowers the walls so you can see into the rooms.

Other buttons:
- **Labels:** show or hide room names.
- **Plan overlay:** lays the original drawing under the model, so you can check it matches.
- **Measure:** click two points to get the distance. Points snap to walls.
- **Open all doors:** opens or closes every door at once.

## What's real and what's a guess

- **From the drawing:** walls, doors, windows, room shapes and room sizes.
- **Guesses:** heights, because the drawing doesn't give them. That covers the ceiling (2.4 m), doors (2.0 m) and window sills and tops. Change them under **Assumptions**: each value shows *Guess* or *Yours*, and **Guess all** resets them.
- **Placeholders:** all the furniture, which stays clear of doorways and walkways. The one exception is the rug in the women's salon, which is where the drawing puts it.

Your heights, field of view and removed furniture are saved in your browser. They stay between visits but don't carry over to another browser or computer.

## Changing the layout

Everything in the model is generated from `data/house.json`. To move furniture, fix a wall or add another floor, edit that file. Adding a new floor plan means transcribing it into the same format, which is the step Claude Code can help with, using `CLAUDE.md` for the details.
