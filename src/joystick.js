// The on-screen stick for walking on a touch screen.
//
// Its own finger moves it, so another finger can turn the view at the same time.
// `x` and `y` run from -1 to 1; y is negative when pushed up (forwards).

// Fallback looks. `:where()` has no weight, so any rule in styles.css wins over these.
const BASICS = `
  :where(#joystick) { position: absolute; left: 24px; bottom: 24px; width: 112px; height: 112px;
    border-radius: 50%; background: rgba(255, 255, 255, .35); }
  :where(#joystick .stick) { position: absolute; left: 32px; top: 32px; width: 48px; height: 48px;
    border-radius: 50%; background: rgba(255, 255, 255, .85); }`;

export class Joystick {
  // `onPush` is called when the stick is first moved.
  constructor(stage, onPush) {
    const style = document.createElement('style');
    style.textContent = BASICS;
    document.head.prepend(style);

    this.element = document.createElement('div');
    this.element.id = 'joystick';
    this.element.setAttribute('aria-hidden', 'true');
    this.element.style.touchAction = 'none';
    this.element.style.display = 'none';
    this.stick = document.createElement('div');
    this.stick.className = 'stick';
    this.element.append(this.stick);
    stage.append(this.element);

    this.onPush = onPush;
    this.visible = false;
    this.finger = null;
    this.x = 0;
    this.y = 0;
    this.element.addEventListener('pointerdown', e => this.press(e));
    this.element.addEventListener('pointermove', e => this.drag(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.element.addEventListener(type, e => { if (e.pointerId === this.finger) this.release(); });
    }
  }

  show(on) {
    if (on === this.visible) return;
    this.visible = on;
    this.element.style.display = on ? '' : 'none';
    if (!on) this.release();
  }

  press(e) {
    if (this.finger !== null) return;
    e.preventDefault();
    this.finger = e.pointerId;
    // Capture keeps the stick moving when the finger slides off it.
    this.element.setPointerCapture(e.pointerId);
    this.onPush();
    this.drag(e);
  }

  drag(e) {
    if (e.pointerId !== this.finger) return;
    const box = this.element.getBoundingClientRect();
    const reach = box.width / 2;
    let x = (e.clientX - box.left - reach) / reach;
    let y = (e.clientY - box.top - box.height / 2) / reach;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    // A small dead zone, so resting a thumb in the middle does not creep.
    const still = length < 0.12;
    this.x = still ? 0 : x;
    this.y = still ? 0 : y;
    // `translate` leaves the `transform` property free for the stylesheet.
    this.stick.style.translate = `${x * reach * 0.6}px ${y * reach * 0.6}px`;
  }

  release() {
    this.finger = null;
    this.x = 0;
    this.y = 0;
    this.stick.style.translate = '0px 0px';
  }
}
