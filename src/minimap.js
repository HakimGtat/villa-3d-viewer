// 2D plan in the corner, drawn from house.json.
const MARGIN = 0.6;
const SCALE = 9;

export class Minimap {
  constructor(canvas, onPick) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    canvas.addEventListener('click', e => {
      const r = canvas.getBoundingClientRect();
      const [x, y] = this.toPlan((e.clientX - r.left) / r.width * this.w, (e.clientY - r.top) / r.height * this.h);
      onPick(x, y);
    });
  }

  setFloor(floor, built) {
    this.floor = floor;
    this.built = built;
    const rects = floor.walls.map(w => w.r);
    this.x0 = Math.min(...rects.map(r => r[0])) - MARGIN;
    this.y0 = Math.min(...rects.map(r => r[2])) - MARGIN;
    const x1 = Math.max(...rects.map(r => r[1])) + MARGIN;
    const y1 = Math.max(...rects.map(r => r[3])) + MARGIN;
    this.w = (x1 - this.x0) * SCALE;
    this.h = (y1 - this.y0) * SCALE;
    this.y1 = y1;
    const dpr = Math.min(devicePixelRatio, 2);
    this.canvas.width = this.w * dpr;
    this.canvas.height = this.h * dpr;
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  toMap(x, y) {
    return [(x - this.x0) * SCALE, (this.y1 - y) * SCALE];
  }

  toPlan(px, py) {
    return [px / SCALE + this.x0, this.y1 - py / SCALE];
  }

  rect(r) {
    const [a, b] = this.toMap(r[0], r[3]);
    this.ctx.fillRect(a, b, (r[1] - r[0]) * SCALE, (r[3] - r[2]) * SCALE);
  }

  draw(viewer, activeRoom) {
    const { ctx, floor, built } = this;
    ctx.clearRect(0, 0, this.w, this.h);
    for (const room of floor.rooms) {
      ctx.fillStyle = room === activeRoom ? '#c4d0dc' : '#f2f0ec';
      room.rects.forEach(r => this.rect(r));
    }
    ctx.fillStyle = '#c9c5bc';
    built.footprints.forEach(f => this.rect(f.rect));
    ctx.fillStyle = '#4c5560';
    built.colliders.forEach(r => this.rect(r));
    for (const d of built.doors) {
      ctx.fillStyle = d.t > 0.5 ? '#d9c6a8' : '#a9855a';
      this.rect(d.rect);
    }
    if (!viewer) return;
    const [mx, my] = this.toMap(viewer.x, viewer.y);
    const half = viewer.fov * Math.PI / 360;
    ctx.fillStyle = 'rgba(54, 73, 94, .25)';
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.arc(mx, my, 28, viewer.heading - half, viewer.heading + half);
    ctx.fill();
    ctx.fillStyle = '#36495e';
    ctx.beginPath();
    ctx.arc(mx, my, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}
