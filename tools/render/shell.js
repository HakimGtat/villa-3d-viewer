// Writes the finished house, as the page shows it from outside, to a file for outside.py.
//
//   node tools/render/shell.js [house] [http://localhost:8000]      (needs Playwright and serve.py)
//
// The result is .blender/shell-<house>.json: every shape in world metres with the name of
// its surface, and where the tour stands in each room, so the pictures and the page can never show two different houses.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const house = process.argv[2] ?? 'villa'; // an id in src/houses.js
const site = process.argv[3] ?? 'http://localhost:8000';
const pictures = `.blender/pictures-${house}`; // those the page draws itself or takes from a model
const out = path.join(__dirname, `../../.blender/shell-${house}.json`);

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  await page.goto(`${site}/house.html?fresh&house=${house}`);
  await page.waitForFunction(() => window.app, null, { timeout: 60000 });
  const shown = await page.evaluate(() => window.app.house.id);
  if (shown !== house) throw new Error(`There is no house called ${house} in src/houses.js`);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(3000);
  const { shell, drawn } = await page.evaluate(pictures => {
    const { app } = window;
    app.engine.renderer.setAnimationLoop(null);
    app.setRoof(true);
    app.scene.updateMatrixWorld(true);
    const names = new Map(Object.entries(app.mats).filter(([, m]) => m?.isMaterial).map(([name, m]) => [m, name]));
    for (const [id, m] of [...app.mats.walls, ...app.mats.floors]) names.set(m, `room ${id}`);
    const drawn = {};
    const picture = map => {
      const image = map?.image;
      if (!image) return null;
      if (image.src && !/^(data|blob):/.test(image.src)) return new URL(image.src).pathname.slice(1);
      if (!(image instanceof HTMLCanvasElement || image instanceof HTMLImageElement || image instanceof ImageBitmap)) return null;
      const name = `${map.source.uuid}.png`;
      if (!drawn[name]) {
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [image.width, image.height];
        canvas.getContext('2d').drawImage(image, 0, 0);
        drawn[name] = canvas.toDataURL('image/png').split(',')[1];
      }
      return `${pictures}/${name}`;
    };
    const itemOf = o => (!o ? null : o.userData.itemId ?? itemOf(o.parent)); // the piece of furniture it belongs to
    const materials = {};
    const meshes = [];
    const round = (list, by) => Array.from(list, v => Math.round(v * by) / by);
    app.built[0].group.traverseVisible(o => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry.attributes.position) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m.isMeshBasicMaterial || m.visible === false) return; // painted light
      const name = o.userData.outsideOnly ? 'sheer' : names.get(m) ?? m.uuid;
      materials[name] ??= {
        color: [m.color.r, m.color.g, m.color.b], rough: m.roughness, metal: m.metalness, clear: m.transparent ? m.opacity : 1,
        map: picture(m.map), normal: picture(m.normalMap), repeat: m.map ? [m.map.repeat.x, m.map.repeat.y] : [1, 1],
        painted: !!m.vertexColors && !!o.geometry.attributes.color, flip: m.map ? m.map.flipY : true, glow: m.emissive && (m.emissive.r + m.emissive.g > 0) && m.emissiveIntensity > 0,
      };
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const p = g.attributes.position;
      const points = [];
      for (let i = 0; i < p.count; i++) points.push(p.getX(i), -p.getZ(i), p.getY(i)); // to plan x, y, height
      const uv = g.attributes.uv ? Array.from({ length: p.count * 2 }, (_, i) => g.attributes.uv.getComponent(i >> 1, i % 2)) : null;
      const tint = g.attributes.color && m.vertexColors ? Array.from({ length: p.count * 3 }, (_, i) => g.attributes.color.getComponent(Math.floor(i / 3), i % 3)) : null;
      meshes.push({ material: name, item: itemOf(o), tint: tint && round(tint, 1e3), smooth: !!o.parent && app.built[0].furniture === o.parent.parent, points: round(points, 1e4), uv: uv && round(uv, 1e4), index: g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i) });
    });
    // The tour's own stops, and for each the side its largest window looks to, for the sun.
    const rooms = app.tour.stops.filter(s => !s.overview).map(({ room, x, y, yaw, within }) => {
      const sides = app.floor.walls.flatMap(({ r, open = [] }) => open.filter(o => o.type === 'window').flatMap(o => {
        const alongX = r[1] - r[0] > r[3] - r[2];
        const along = (o.from + o.to) / 2;
        const across = alongX ? [r[2], r[3]] : [r[0], r[1]];
        // Seen from the room just inside one face, the window looks out over the other.
        return [[across[0] - 0.05, alongX ? 90 : 0], [across[1] + 0.05, alongX ? 270 : 180]]
          .filter(([at]) => within.some(q => (alongX ? along > q[0] && along < q[1] && at > q[2] && at < q[3] : at > q[0] && at < q[1] && along > q[2] && along < q[3])))
          .map(([, side]) => ({ side, size: o.to - o.from }));
      })).sort((a, b) => b.size - a.size);
      return { name: room, x, y, facing: yaw * 180 / Math.PI + 90, sun: (sides[0]?.side ?? 235) + 25 };
    });
    return { shell: JSON.stringify({ materials, meshes, rooms }), drawn };
  }, pictures);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, shell);
  const folder = path.join(__dirname, '../..', pictures);
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder);
  for (const [name, data] of Object.entries(drawn)) fs.writeFileSync(path.join(folder, name), Buffer.from(data, 'base64'));
  console.log(`${JSON.parse(shell).meshes.length} shapes, ${(shell.length / 1e6).toFixed(1)} MB`);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
