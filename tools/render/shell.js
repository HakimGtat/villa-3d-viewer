// Writes the finished house, as the page shows it from outside, to a file for outside.py.
//
//   node tools/render/shell.js [http://localhost:8000]      (needs Playwright and serve.py)
//
// The result is .blender/shell.json: every shape in world metres with the name of its
// surface, so the pictures and the page can never show two different houses.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const site = process.argv[2] ?? 'http://localhost:8000';
const out = path.join(__dirname, '../../.blender/shell.json');

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  await page.goto(`${site}/?fresh`);
  await page.waitForFunction(() => window.app, null, { timeout: 60000 });
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(3000);
  const shell = await page.evaluate(() => {
    const { app } = window;
    app.engine.renderer.setAnimationLoop(null);
    app.setRoof(true);
    app.scene.updateMatrixWorld(true);
    const names = new Map(Object.entries(app.mats).filter(([, m]) => m?.isMaterial).map(([name, m]) => [m, name]));
    for (const [id, m] of [...app.mats.walls, ...app.mats.floors]) names.set(m, `room ${id}`);
    const picture = map => map?.image?.src && !map.image.src.startsWith('data:') && !map.image.src.startsWith('blob:') ? new URL(map.image.src).pathname.slice(1) : null;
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
        flip: m.map ? m.map.flipY : true, glow: m.emissive && (m.emissive.r + m.emissive.g > 0) && m.emissiveIntensity > 0,
      };
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const p = g.attributes.position;
      const points = [];
      for (let i = 0; i < p.count; i++) points.push(p.getX(i), -p.getZ(i), p.getY(i)); // to plan x, y, height
      const uv = g.attributes.uv ? Array.from({ length: p.count * 2 }, (_, i) => g.attributes.uv.getComponent(i >> 1, i % 2)) : null;
      meshes.push({ material: name, smooth: !!o.parent && app.built[0].furniture === o.parent.parent, points: round(points, 1e4), uv: uv && round(uv, 1e4), index: g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i) });
    });
    return JSON.stringify({ materials, meshes });
  });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, shell);
  console.log(`${JSON.parse(shell).meshes.length} shapes, ${(shell.length / 1e6).toFixed(1)} MB`);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
