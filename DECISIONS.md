# Decisions made for you

You asked for this to be done unattended, so every choice is listed here. **Ticked = in place now.** To change one, untick it, write what you'd like next to it, and ask Claude to apply the changes.

## Direction
- [x] 1. **No build tools.** Still plain files and Three.js, easy to read and to host.
- [x] 2. **Friends can't edit the architect's walls, rooms or doors.** They change furniture, finishes, light and heights, so it always stays your villa.
- [x] 3. **Nothing is stored online.** A share link carries the whole design inside the address. No accounts, no server, no tracking. Requests are the one exception, see 53.
- [x] 4. **A shared design never overwrites the visitor's own** unless they press "Make it mine".
- [x] 5. **Only free CC0 models and textures**, kept in the repo with credits. Kenney's kit was skipped because its toy look clashed with the realistic pieces.
- [x] 6. **Nothing committed or pushed.** That stays your call.

## Look
- [x] 7. White controls with one deep tile green, turning dark in the evening. Font: Familjen Grotesk.
- [x] 8. Seven styles: Black and white (the default, see 41), Warm modern, Scandinavian, Moroccan riad, Coastal, Dark and moody, Japandi.
- [x] 9. The starting home has a Moroccan women's salon (low seating along the walls, a lantern, a diamond rug) and a modern gents' salon with charcoal sofas. The drawing only shows a small rug in the women's salon (1.82 × 1.0 m at 7.28, 5.4); the one there now is larger (2.3 × 3.4 m).
- [x] 10. Planting, trees and paving around the house. The paving in front, the cypresses and the wall round the plot follow the architect's pictures. The planting beds and the trees are mine.
- [x] 11. The sun's direction is a guess, because the plan shows no north.
- [x] 12. The page opens at 3 pm.

## Editing
- [x] 13. Pieces snap to walls within 20 cm, and beds, sofas and similar turn their backs to the wall. Hold Alt to turn this off.
- [x] 14. Designing happens from straight above, like a floor plan, with a switch to 3D or Walk. On foot, a dragged piece stays within 9 m and stops at the first wall. Any piece can be lifted with the arrows above it, the Height button or Page Up and Page Down.
- [x] 14b. A dragged piece slides along walls and around other furniture. It can't pass through them or leave the house.
- [x] 15. Blocking a room is allowed, but a message says so. Pieces added with a tap avoid blocking the way.
- [x] 16. Choosing a style clears per-room colours, so the whole house matches. Undo brings them back.
- [x] 17. Emptying the house or starting over happens at once, with an Undo button instead of an "Are you sure?".
- [x] 18. Garden furniture and plants can also go on the porch and in the planted courts. Nothing goes on the lawn.
- [x] 19. Up to 300 pieces per design and 80 undo steps.
- [x] 20. Room names are hidden while designing, because they covered the furniture.

## Moving around
- [x] 21. The tour has 10 stops and lasts about two minutes. Its words are in `ROOMS` at the top of `src/tour.js`.
- [x] 22. Dragging the view or walking off ends the tour rather than pausing it.
- [x] 23. Visitors can step onto the porch and the terrace but not into the garden.
- [x] 24. A slight head movement while walking. It is off for people who ask their device for less motion.
- [x] 25. On phones, the furniture list starts folded so the whole house shows.
- [x] 26. Picture quality lowers itself on slow devices.

## The latest round
- [x] 34. The surroundings are invented: hedges, trees and low hills. The street in front has the crossing of the architect's pictures.
- [x] 35. Curtains are pleated cloth on a slim black rail with a sheer behind them, always open beside the glass.
- [x] 36. Pieces can be lifted freely, even to float. They can't pass through other pieces.
- [x] 37. The realistic pictures: five outside views by day, at sunset and at night, and six rooms by day only. Each is always shown whole, never cropped. The list and its words are in `src/renders/views.js`.
- [x] 38. The terrace outside the living room follows the architect's drawing. The garden seats on it are mine, from the furniture list.
- [x] 39. The furniture in the pictures is made only for the pictures. It is not the furniture in the 3D villa, and it never follows a visitor's design. The page says so.
- [x] 40. **Black and white interiors in the pictures.** Simple and modern: white walls, black and white furniture, with oak and a little brass for warmth. The women's salon keeps its Moroccan seating. The rooms are written in `tools/render/rooms.py`, and the reasons are in `docs/picture-brief.md`. The 3D villa now opens in the same spirit, see 41.

## The realistic look
- [x] 41. **The 3D villa opens in Black and white**, a new style close to the pictures: warm white walls, pale oak, limestone, black and charcoal, a little brass. To open in the old look again, set `DEFAULT_STYLE` in `src/design.js` to `'warm'`. Every older style is still there.
- [x] 42. **A style now also dresses the furniture** that has no colour of its own: cloth, wood, metal, books and prints. A colour a visitor picks for a piece always wins.
- [x] 43. **The outside in the 3D villa** is now the architect's, in every style, see 46.
- [x] 44. **View > From outside, with the roof** shows the finished house from the garden. The overview still opens with the roof off.
- [x] 45. **Some starting furniture was swapped or moved** to suit the look, with seven new pieces: two black tables, a bar of light, a lake print, a branch vase, a splashback and kitchen things. A link made earlier keeps its style and colours but shows the new starting furniture, and forgets a change it made to a piece that was swapped or moved.

## The architect's outside
- [x] 46. **The outside follows the newer drawing set**: white plaster blocks of different heights, beige window panels in dark frames, the canopy, the terrace, the steps and the wall lamps. Its floor plan is line for line the same as the older one, so no room moved.
- [x] 47. **The heights are the drawing's:** ceiling 3.20 m, windows from 1.00 to 2.80 m, floors 0.45 m above the ground. The inner doors (2.35 m) are still a guess. A home saved earlier keeps the heights its owner changed.
- [x] 48. **From outside, the curtains are drawn shut**, as in the architect's pictures. Indoors they stay open.
- [x] 49. **The street and paving are a little wet** and mirror the house, only from outside and only in the two best picture qualities.
- [x] 50. **From outside, the plot wall nearest to you is hidden**, so it doesn't block the house.
- [x] 51. The six room pictures show the real heights (ceiling 3.20 m), with curtains and kitchen units up to the ceiling.
- [x] 52. The garden lounge set is now woven, with cream and teal cushions, like the terrace in the architect's pictures. It keeps its place and size in saved designs.

## Requests
- [x] 53. **Requests are stored in Google Firebase, once you connect it.** Free, and it doesn't pause when little used. The other options are compared in `docs/requests.md`.
- [x] 54. **Requests are open**, connected to the Firebase project `vizualiz3`. To close them, see `docs/requests.md`. On this computer, `?practice` tries it with invented people.
- [x] 55. **People send their floor plan with the request.** The form asks them to cover names and addresses first. Besides the home, it asks only for a name and an email address.
- [x] 56. Nothing is sent by itself. You get a ready-made email to change and send.
- [x] 57. **The front page is the request page**, with the villa and the farmhouse as examples. New homes join the list in `src/houses.js`. Links shared earlier still open the home they were made for.
- [x] 58. **Plans are stored in the free database**, in pieces, up to 9 MB for each request. Firebase's own file storage now needs a billing account.
- [x] 59. **Each person chooses whether their home may become an example.** Nothing is shown without a yes.

## Left for you
- [x] 60. **Requests are kept until the home is built, or 6 months after a decline.** The form says so. Deleting is done by hand on `review.html`, which marks declined requests that are due.
- [ ] 61. **Contact address:** choose one where people can ask you to delete their request, and add it to the form.
- [ ] 27. **Try it on a real phone.** It was only tested at phone sizes on this computer.
- [x] 28. **Online.** Cloudflare publishes `main` at https://3dfloorplans.kimo-g.workers.dev/ (project `3dfloorplans`).
- [x] 29. **Link previews.** `index.html` and `renders.html` give chat apps the full address of their picture. If the site moves, change it there.
- [ ] 30. **Settle the furniture list before sharing.** Removing a type later, or moving the starting pieces in `data/house.json`, changes links people already have.
- [ ] 32. **Fill in `questions.html`**: the inner doors, which way is north and the unclear parts of the drawing. Answers are saved in `plans/answers.json`, which is kept off GitHub because it can include the plot's location.
- [x] 33. **The outside in the realistic pictures** is now the architect's, see 46. `tools/render/villa.py` still makes the older design with split stone and cedar.
- [ ] 31. **Update your lessons.** They explain the old code.
