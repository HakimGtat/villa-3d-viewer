// Beds and the crib. See seating.js for how builders work.

function bedWith(k, { w, d, h }, { headboard, cover, throwOver, pillows }) {
  const back = -d / 2;
  k.legs('darkWood', w - 0.2, d - 0.2, 0.1, 0.06);
  k.box('headboard', w - 0.14, 0.14, d - 0.12, 0, 0.08, 0, { r: 0.01 });
  // Wooden panels behind the bed, with a cushion for each sleeper.
  const panels = Math.max(2, Math.round(w / 0.45));
  for (let i = 0; i < panels; i++) k.box('headboard', w / panels - 0.004, h - 0.12, 0.035, -w / 2 + w / panels * (i + 0.5), 0.12, back + 0.018, { r: 0.003 });
  const each = (w - 0.1) / pillows;
  k.box('bedding', w - 0.13, 0.24, d - 0.14, 0, 0.22, 0.02, { r: 0.06, puff: 0.006 });
  const lie = 0.46;
  for (let i = 0; i < pillows; i++) {
    const x = -w / 2 + 0.05 + each * (i + 0.5);
    k.cushion(headboard, each - 0.02, 0.4, 0.09, x, h - 0.48, back + 0.085, { fat: 0.03, seed: i });
    k.scatter('bedding', each - 0.06, 0.22, 0.52, x, lie + 0.06, back + 0.31, [0.72, 0, 0], i + 1);
    k.scatter(cover, each - 0.24, 0.18, 0.44, x + (i ? -0.02 : 0.03), lie + 0.09, back + 0.47, [0.95, 0, i ? 0.05 : -0.06], i + 4);
  }
  // The duvet hangs over the sides and the foot; its top is folded back below the pillows.
  const top = w - 0.1;
  const long = d - 0.7;
  const start = d / 2 - long;
  const cloth = { bulge: 0.034, crease: 0.009, seed: 1 };
  k.blanket(cover, top, long - 0.04, 0.29, 0, lie, start, cloth);
  k.blanket('bedding', top + 0.012, 0.3, 0.24, 0, lie + 0.012, start - 0.02, { ...cloth, front: 0, back: -0.02 });
  k.blanket(throwOver, top + 0.012, 0.55, 0.33, 0, lie + 0.012, d / 2 - 0.78, { ...cloth, front: 0, back: long - 0.78 });
}

function bed(k, size) {
  bedWith(k, size, { headboard: 'linen', cover: 'tint:linenLight', throwOver: 'throw', pillows: size.w > 1.3 ? 2 : 1 });
}

function singleBed(k, size) {
  bedWith(k, size, { headboard: 'linen', cover: 'tint:sage', throwOver: 'throw', pillows: 1 });
}

function crib(k, { w, d, h }) {
  const t = 0.04;
  k.legs('white', w, d, h, t);
  for (const y of [0.3, h - 0.05]) {
    for (const s of [-1, 1]) {
      k.box('white', w - t, 0.035, 0.025, 0, y, s * (d - t) / 2, { r: 0.008 });
      k.box('white', 0.025, 0.035, d - t, s * (w - t) / 2, y, 0, { r: 0.008 });
    }
  }
  const bars = (length, place) => {
    const n = Math.round(length / 0.085);
    for (let i = 1; i < n; i++) place(-length / 2 + length * i / n);
  };
  const tall = h - 0.36;
  for (const s of [-1, 1]) {
    bars(w - t, x => k.cyl('oak', 0.008, 0.008, tall, x, 0.32, s * (d - t) / 2, { sides: 8 }));
    bars(d - t, z => k.cyl('oak', 0.008, 0.008, tall, s * (w - t) / 2, 0.32, z, { sides: 8 }));
  }
  k.box('bedding', w - 0.08, 0.12, d - 0.08, 0, 0.33, 0, { r: 0.04 });
  k.box('tint:sage', (w - 0.08) * 0.6, 0.05, d - 0.07, w * 0.17, 0.43, 0, { r: 0.022, wrinkle: 0.006 });
  k.pillow('bedding', 0.24, 0.09, 0.34, -w / 2 + 0.2, 0.44, 0);
}

export const bedroom = { bed, singleBed, crib };
