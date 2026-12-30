// Invented people for practice mode. example.com addresses can never belong to anyone.
export const SAMPLES = [
  {
    id: 'sample-1', status: 'new', createdAt: '2026-12-28T17:20:00Z',
    wants: ['model', 'outside', 'rooms'], plan: 'drawing', area: 210, floors: 2, bedrooms: 4, bathrooms: 3, style: 'riad',
    story: 'A family house around a small courtyard with a fountain. The kitchen should open onto it.\n\nWe would like a separate salon for guests, near the front door.',
    name: 'Sample Salma', email: 'salma@example.com',
  },
  {
    id: 'sample-2', status: 'new', createdAt: '2026-12-27T09:05:00Z',
    wants: ['model'], plan: 'sketch', area: 95, floors: 1, bedrooms: 2, style: 'scandi',
    story: 'A small holiday house by a lake, all on one floor, with a big window on the water side.',
    name: 'Sample Jonas', email: 'jonas@example.com',
  },
  {
    id: 'sample-3', status: 'accepted', createdAt: '2026-12-20T14:40:00Z', decidedAt: '2026-12-21T08:00:00Z',
    wants: ['outside', 'rooms'], plan: 'drawing', area: 160, floors: 1, bedrooms: 3, bathrooms: 2,
    story: 'We are choosing between stone and white plaster for the front and want to see both.',
    name: 'Sample Priya', email: 'priya@example.com',
  },
  {
    id: 'sample-4', status: 'declined', createdAt: '2026-12-18T11:15:00Z', decidedAt: '2026-12-18T19:30:00Z',
    wants: ['rooms'], plan: 'none', style: 'dark',
    story: 'Can you make pictures of a twelve-storey hotel by next week?',
    name: 'Sample Theo', email: 'theo@example.com',
  },
];
