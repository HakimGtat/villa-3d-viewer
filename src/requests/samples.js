// Invented people for practice mode. example.com addresses can never belong to anyone.
export const SAMPLE_PLAN = 'plans/farmhouse.png'; // every sample's plan. Its source is in plans/CREDITS.md

const KNOWN = { plan: 1, measured: 'yes', labelled: 'yes', storeys: 'one', street: 'bottom', north: 'top', sharing: 'yes' };

export const SAMPLES = [
  {
    ...KNOWN, id: 'sample-1', status: 'new', createdAt: '2026-12-28T17:20:00Z',
    street: 'left', example: 'villa', style: 'riad', outside: 'Flat roof, sand-coloured plaster and a carved wooden door.',
    notes: 'Five of us will live here, with a grandmother who uses a walking frame, so wide paths please.\n\nA separate salon for guests, near the front door.',
    name: 'Sample Salma', email: 'salma@example.com',
  },
  {
    ...KNOWN, id: 'sample-2', status: 'new', createdAt: '2026-12-27T09:05:00Z',
    measured: 'no', measure: 'The long kitchen wall is 5.20 m.', labelled: 'no', rooms: 'Living room at the bottom, two bedrooms at the top, the bathroom between them.',
    storeys: 'two', north: 'unsure', example: 'other', style: 'scandi', sharing: 'no',
    name: 'Sample Jonas', email: 'jonas@example.com',
  },
  {
    ...KNOWN, id: 'sample-3', status: 'accepted', createdAt: '2026-12-20T14:40:00Z', decidedAt: '2026-12-21T08:00:00Z',
    example: 'farmhouse', notes: 'Please keep the old dining table: 2.40 m long.',
    name: 'Sample Priya', email: 'priya@example.com',
  },
  {
    ...KNOWN, id: 'sample-4', status: 'declined', createdAt: '2026-12-18T11:15:00Z', decidedAt: '2026-12-18T19:30:00Z',
    storeys: 'more', notes: 'A twelve-storey hotel, by next week.', name: 'Sample Theo', email: 'theo@example.com',
  },
];
