// The map in the Rooms panel, drawn from house.json. It is redrawn only when
// something on it has changed.
const MARGIN = 0.3;
const VIEW_LENGTH = 3; // metres that the "what you see" wedge reaches

const overlap = (r, x, y) => x >= r[0] && x <= r[1] && y >= r[2] && y <= r[3];

export class Minimap {
  // onPick(x, y): a spot was pressed. onPoint(room | null): the mouse is over a room.
  constructor(canvas, app, onPick, onPoint) {
    this.canvas = canvas;
    this.app = app;
    this.ctx = canvas.getContext('2d');
    this.visible = false;
    this.drawn = '';
    canvas.addEventListener('click', e => onPick(...this.planPoint(e)));
    canvas.addEventListener('pointermove', e => onPoint(this.roomAt(...this.planPoint(e))));
    canvas.addEventListener('pointerleave', () => onPoint(null));
    this.setBounds();
  }

  setBounds() {
    const rects = this.app.floor.walls.map(w => w.r);
    this.x0 = Math.min(...rects.map(r => r[0])) - MARGIN;
    this.x1 = Math.max(...rects.map(r => r[1])) + MARGIN;
    this.y0 = Math.min(...rects.map(r => r[2])) - MARGIN;
    this.y1 = Math.max(...rects.map(r => r[3])) + MARGIN;
    this.canvas.style.aspectRatio = `${this.x1 - this.x0} / ${this.y1 - this.y0}`;
  }

  roomAt(x, y) {
    return this.app.floor.rooms.find(room => room.rects.some(r => overlap(r, x, y))) ?? null;
  }

  // Plan metres under the mouse. The map has plan y pointing up.
  planPoint(e) {
    const box = this.canvas.getBoundingClientRect();
    return [
      this.x0 + (e.clientX - box.left) / box.width * (this.x1 - this.x0),
      this.y1 - (e.clientY - box.top) / box.height * (this.y1 - this.y0),
    ];
  }

  // A short text that differs whenever the picture would.
  fingerprint(viewer) {
    const { current, currentRoom, design } = this.app;
    const doors = current.doors.map(d => (d.t > 0.5 ? 1 : 0)).join('');
    const place = viewer ? [viewer.x, viewer.y, viewer.heading, viewer.fov].map(v => v.toFixed(2)) : [];
    const furniture = design.items.map(i => `${i.type}${i.x},${i.y},${i.rot},${i.w}`).join();
    return [this.canvas.clientWidth, document.body.className, this.app.floor.rooms.indexOf(currentRoom), doors, furniture, ...place].join('|');
  }

  update() {
    if (!this.visible) return;
    const viewer = this.app.views.viewer();
    const now = this.fingerprint(viewer);
    if (now === this.drawn) return;
    this.drawn = now;
    this.draw(viewer);
  }

  draw(viewer) {
    const { ctx, canvas, app } = this;
    const sharpness = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.clientWidth * sharpness;
    canvas.height = canvas.clientHeight * sharpness;
    this.scale = canvas.width / (this.x1 - this.x0);

    const css = getComputedStyle(canvas);
    const color = name => css.getPropertyValue(`--${name}`).trim();
    for (const room of app.floor.rooms) this.fill(room.rects, color(room === app.currentRoom ? 'accent-soft' : 'sunken'));
    this.fill(app.current.footprints.map(f => f.rect), color('line'));
    this.fill(app.floor.walls.map(w => w.r), color('ink'));
    this.fill(app.current.doors.map(d => d.rect), color('surface'));
    this.fill(app.current.doors.filter(d => d.t <= 0.5).map(d => d.rect), color('edge'));
    if (viewer) this.drawViewer(viewer, color('accent'), color('surface'));
    ctx.globalAlpha = 1;
  }

  fill(rects, color) {
    this.ctx.fillStyle = color;
    for (const [x0, x1, y0, y1] of rects) {
      this.ctx.fillRect((x0 - this.x0) * this.scale, (this.y1 - y1) * this.scale, (x1 - x0) * this.scale, (y1 - y0) * this.scale);
    }
  }

  // A dot where you stand and a wedge for what you see.
  drawViewer(viewer, color, rim) {
    const { ctx, scale } = this;
    const x = (viewer.x - this.x0) * scale;
    const y = (this.y1 - viewer.y) * scale;
    const half = viewer.fov * Math.PI / 360;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, VIEW_LENGTH * scale, viewer.heading - half, viewer.heading + half);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = rim;
    ctx.lineWidth = scale * 0.25;
    ctx.beginPath();
    ctx.arc(x, y, scale * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill();
  }
}
