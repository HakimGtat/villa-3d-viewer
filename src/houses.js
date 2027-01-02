// The houses this site can show. `?house=<id>` in the address opens one; without it, or
// with a name that is not listed, the villa opens. Each house is one file in data/.
// The id is also in share links, in requests and in the name under which a browser saves a
// design, so never rename one.
//   renders:   it has a page of finished pictures
//   questions: the owner is asked about it: see src/ui/questionnaire.js
//   example:   how the front page shows it. Without this, the house is not listed there
const HOUSES = {
  villa: {
    file: 'data/house.json', renders: true, questions: true,
    example: { name: 'Modern villa', text: 'White plaster, a flat roof and an indoor garden. Three bedrooms and two salons.', picture: 'renders/front-page/villa.webp' },
  },
  farmhouse: {
    file: 'data/farmhouse.json', renders: true,
    example: { name: 'Farmhouse', text: 'One floor with two porches, from a 1934 drawing by the US government. Three bedrooms.', picture: 'renders/front-page/farmhouse.webp' },
  },
};
const FIRST = 'villa';

export const EXAMPLES = Object.entries(HOUSES)
  .filter(([, house]) => house.example)
  .map(([id, house]) => ({ id, renders: !!house.renders, ...house.example }));

export function chosenHouse() {
  const id = new URLSearchParams(location.search).get('house');
  return Object.hasOwn(HOUSES, id ?? '') ? id : FIRST;
}

// The house plan, with its id and what is listed above.
export async function loadHouse(id) {
  const answer = await fetch(HOUSES[id].file);
  if (!answer.ok) throw new Error('The house plan could not be loaded. Check your connection and try again.');
  return { ...await answer.json(), ...HOUSES[id], id };
}

// What a link needs in its address to open this house in house.html.
export const addressOf = id => (id === FIRST ? '' : `?house=${id}`);
