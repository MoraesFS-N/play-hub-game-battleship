import { coast } from './atmosphere';
const narrow = () => window.innerWidth <= 600;
let focusX = 0.5,
  focusY = 0.5;
let bearing: number | undefined,
  pitch: number | undefined,
  zoom = 1;
export function projection(angle: number, tilt: number) {
  const rad = Math.PI / 180;
  const x = Math.cos(angle * rad),
    y = Math.sin(angle * rad),
    h = Math.sin(tilt * rad);
  const span = Math.abs(x) + Math.abs(y);
  const a = x / span,
    b = (-h * y) / span,
    c = y / span,
    d = (h * x) / span;
  const det = a * d - b * c;
  return { a, b, c, d, h, det, dx: y / Math.tan(tilt * rad), dy: -x / Math.tan(tilt * rad) };
}
export function cameraPlane() {
  return projection(bearing ?? (narrow() ? 14 : 27), pitch ?? (narrow() ? 59 : 46));
}
export function controls(view: HTMLElement, grid: HTMLElement) {
  const frame = document.createElement('div');
  frame.className = 'lens';
  frame.append(coast(), view);
  const panel = document.createElement('details');
  panel.className = 'camera';
  panel.innerHTML = `<summary>Câmera</summary><div>
    <label>Giro<input type="range" min="-180" max="180" step="1"></label>
    <label>Inclinação<input type="range" min="32" max="76" step="1"></label>
    <label>Zoom<input type="range" min="100" max="165" step="5"></label>
    <button type="button">Restaurar</button></div>`;
  const [turn, lift, scale] = Array.from(panel.querySelectorAll('input'));
  function apply() {
    const { a, b, c, d, h, det } = cameraPlane();
    const direction = bearing ?? (narrow() ? 14 : 27);
    frame.classList.toggle('rotated', direction < 14 || direction > 70 || h < 0.68);
    turn.value = String(bearing ?? (narrow() ? 14 : 27));
    lift.value = String(pitch ?? (narrow() ? 59 : 46));
    scale.value = String(zoom * 100);
    frame.style.setProperty('--ratio', String(1 / h));
    frame.style.setProperty('--zoom', zoom * 100 + '%');
    frame.style.setProperty(
      '--plane',
      `translate(${(1 - a - c) * 50}%,${(h - b - d) * 50}%) matrix(${a},${b},${c},${d},0,0)`,
    );
    const k = (narrow() ? 0.9 : 0.79) / det;
    grid.style.setProperty('--upright', `matrix(${k * d},${-k * b},${-k * c},${k * a},0,0)`);
    frame.classList.toggle('magnified', zoom > 1);
  }
  function restore() {
    frame.scrollTo(
      focusX * frame.scrollWidth - frame.clientWidth / 2,
      focusY * frame.scrollHeight - frame.clientHeight / 2,
    );
  }
  frame.onscroll = () => {
    if (!frame.isConnected || !document.body.classList.contains('angled') || zoom === 1) return;
    focusX = (frame.scrollLeft + frame.clientWidth / 2) / frame.scrollWidth;
    focusY = (frame.scrollTop + frame.clientHeight / 2) / frame.scrollHeight;
  };
  // Middle-button drag pans without intercepting targeting or ship placement.
  frame.onpointerdown = (e) => {
    if (zoom === 1 || e.button !== 1) return;
    e.preventDefault();
    frame.setPointerCapture(e.pointerId);
    frame.onpointermove = (move) => frame.scrollBy(-move.movementX, -move.movementY);
    frame.onlostpointercapture = () => (frame.onpointermove = null);
  };
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') panel.open = false;
  });

  turn.oninput = () => {
    bearing = +turn.value;
    apply();
  };
  lift.oninput = () => {
    pitch = +lift.value;
    apply();
  };
  let animation = 0;
  scale.oninput = () => {
    cancelAnimationFrame(animation);
    const from = zoom,
      target = +scale.value / 100,
      start = performance.now();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const x = focusX,
      y = focusY;
    function step(now: number) {
      if (!frame.isConnected) return;
      const t = reduced ? 1 : Math.min(1, (now - start) / 160);
      zoom = from + (target - from) * (1 - (1 - t) ** 3);
      frame.style.setProperty('--zoom', zoom * 100 + '%');
      frame.classList.toggle('magnified', zoom > 1);
      focusX = x;
      focusY = y;
      restore();
      if (t < 1) animation = requestAnimationFrame(step);
    }
    step(start);
  };
  panel.querySelector('button')!.onclick = () => {
    cancelAnimationFrame(animation);
    bearing = pitch = undefined;
    zoom = 1;
    focusX = focusY = 0.5;
    apply();
    restore();
  };
  apply();
  window.onresize = () => {
    apply();
    restore();
  };
  queueMicrotask(restore);
  return { panel, frame };
}
