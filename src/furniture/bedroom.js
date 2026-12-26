// Beds and the crib. See seating.js for how builders work.

function bedWith(k, { w, d, h }, { headboard, cover, throwOver, pillows }) {
  const back = -d / 2;
  k.legs('oak', w - 0.1, d - 0.1, 0.12, 0.05, { round: true });
  k.box('oak', w - 0.02, 0.16, d - 0.05, 0, 0.1, 0.02, { r: 0.015 });
  k.box(headboard, w, h - 0.08, 0.09, 0, 0.08, back + 0.045, { r: 0.04, puff: 0.006 });
  k.box('bedding', w - 0.06, 0.24, d - 0.14, 0, 0.24, 0.05, { r: 0.07 });
  // The duvet hangs a little over the sides and folds back below the pillows.
  const long = d - 0.72;
  k.box(cover, w - 0.005, 0.27, long, 0, 0.26, d / 2 - long / 2, { r: 0.075, puff: 0.012, wrinkle: 0.012 });
  k.box('bedding', w, 0.075, 0.26, 0, 0.475, d / 2 - long + 0.06, { r: 0.035, wrinkle: 0.006 });
  k.box(throwOver, w, 0.27, 0.5, 0, 0.3, d / 2 - 0.42, { r: 0.07, puff: 0.012, wrinkle: 0.004 });
  const each = (w - 0.1) / pillows;
  for (let i = 0; i < pillows; i++) {
    const x = -w / 2 + 0.05 + each * (i + 0.5);
    k.pillow('bedding', each - 0.04, 0.2, 0.44, x, 0.5, back + 0.3, [0.55, 0, 0]);
    k.pillow(cover, each - 0.16, 0.16, 0.38, x, 0.52, back + 0.45, [0.75, 0, 0]);
  }
}

function bed(k, size) {
  bedWith(k, size, { headboard: 'linen', cover: 'tint:linenLight', throwOver: 'clay', pillows: size.w > 1.3 ? 2 : 1 });
}

function singleBed(k, size) {
  bedWith(k, size, { headboard: 'oak', cover: 'tint:sage', throwOver: 'ochre', pillows: 1 });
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
