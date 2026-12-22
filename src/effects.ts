import { panAt, fire, launchDelay, travel, impactDelay } from './atmosphere';
import type { Cell, Ship } from './placement';
import { fireSound } from './sound';
import type { Shot } from './tactical';

// Keep continuous animations in phase when a new projection rebuilds the board.
export function motionPhase(element: HTMLElement, duration: number, offset: number) {
  element.style.setProperty('--period', duration + 'ms');
  element.style.setProperty('--phase', -((performance.now() + offset) % duration) + 'ms');
}

function projectile(mark: HTMLElement, source: Ship | undefined, size: number) {
  const map = mark.closest<HTMLElement>('.map');
  if (!map) return;
  const box = map.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.className = 'trajectory';
  canvas.width = box.width;
  canvas.height = box.height;
  const c = canvas.getContext('2d');
  if (!c) return;
  map.append(canvas);
  const center = (el: Element) => {
    const b = el.getBoundingClientRect();
    return [b.left - box.left + b.width / 2, b.top - box.top + b.height / 2];
  };
  const [x, y] = center(mark);
  let a = box.width * 0.12,
    b = box.height * 0.18;
  if (source) {
    const cells = map.querySelectorAll('.cell'),
      index = source.start.row * size + source.start.column;
    const [sx, sy] = center(cells[index]);
    const [ex, ey] = center(cells[index + (source.length - 1) * (source.horizontal ? 1 : size)]);
    a = sx + (ex - sx) * 0.84;
    b = sy + (ey - sy) * 0.84;
  }
  const height = Math.min(y - 8, b - 8, 40 + Math.hypot(x - a, y - b) * 0.23);
  const start = performance.now();
  function draw(now: number) {
    const t = Math.min(1, (now - start) / travel);
    if (t >= 1 || !canvas.isConnected) {
      canvas.remove();
      return;
    }
    c!.clearRect(0, 0, canvas.width, canvas.height);
    if (source && t < 0.42) {
      c!.save();
      c!.translate(a, b);
      c!.rotate(Math.atan2(y - b - 4 * height, x - a));
      c!.globalAlpha = 1 - t / 0.42;
      c!.fillStyle = '#fff2a6';
      c!.shadowColor = '#ff7024';
      c!.shadowBlur = 18;
      c!.beginPath();
      c!.moveTo(-4, 0);
      c!.lineTo(7, -6);
      c!.lineTo(32, 0);
      c!.lineTo(7, 6);
      c!.fill();
      c!.restore();
    }
    c!.shadowBlur = 8;
    c!.shadowColor = '#ff9927';
    for (let i = 14; i >= 0; i--) {
      const u = Math.max(0, t - i * 0.014);
      c!.globalAlpha = 1 - i / 15;
      c!.fillStyle = i ? '#ffb656' : '#fffee3';
      c!.beginPath();
      c!.arc(a + (x - a) * u, b + (y - b) * u - 4 * height * u * (1 - u), i ? 2 : 4, 0, Math.PI * 2);
      c!.fill();
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}

export function impact(
  mark: HTMLElement,
  result: Shot['result'],
  source: Ship | undefined,
  size: number,
  target: Cell,
) {
  // Wait for layout so stereo follows the projected camera, including rotations.
  requestAnimationFrame(() => {
    const map = mark.closest('.map');
    if (!map || !mark.isConnected) return;
    const box = map.getBoundingClientRect();
    const position = (node: Element) => {
      const rect = node.getBoundingClientRect();
      return panAt(rect.x + rect.width / 2 - box.x, box.width);
    };
    const cells = map.querySelectorAll('.cell');
    const start = source ? source.start.row * size + source.start.column : 0;
    const origin = source
      ? position(cells[start + (source.length - 1) * (source.horizontal ? 1 : size)])
      : -0.76;
    fireSound(
      result === 'MISS',
      result === 'SUNK',
      launchDelay / 1000,
      impactDelay / 1000,
      origin,
      position(mark),
    );
  });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = performance.now();
  fire({ origin: source?.start, target, size, fired: start });
  const splash = result === 'MISS';
  const sunk = result === 'SUNK';
  const burst = document.createElement('span');
  burst.className = 'impact ' + result.toLowerCase();
  burst.style.gridArea = mark.style.gridArea;
  burst.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  // Eight cells across, with the target at the origin and one cell per 64 units.
  canvas.width = canvas.height = 512;
  ctx.translate(256, 256);
  burst.append(canvas);
  mark.classList.add('fresh');
  mark.after(burst);

  const strength = sunk ? 1.45 : 1;
  const duration = sunk ? 940 : 690;
  const particles = Array.from({ length: sunk ? 60 : 38 }, (_, i) => {
    const angle = (Math.PI * 2 * i) / (sunk ? 60 : 38) + Math.random() * 0.13;
    const speed = (85 + Math.random() * 165) * strength;
    return {
      x: Math.cos(angle) * speed * (splash ? 0.63 : 1),
      y: splash ? -115 - Math.random() * 240 : Math.sin(angle) * speed - 80,
      life: 0.48 + Math.random() * (sunk ? 0.65 : 0.35),
      width: 1.6 + Math.random() * 3.7,
    };
  });

  function glow(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    core: string,
    rim: string,
  ) {
    const paint = c.createRadialGradient(x, y, 0, x, y, radius);
    paint.addColorStop(0, core);
    paint.addColorStop(0.55, rim);
    paint.addColorStop(1, 'transparent');
    c.fillStyle = paint;
    c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }

  window.setTimeout(() => projectile(mark, source, size), launchDelay);
  function draw(now: number) {
    const ms = now - start - impactDelay;
    if (ms >= duration || !burst.isConnected) {
      burst.remove();
      return;
    }
    const c = ctx!;
    c.clearRect(-256, -256, 512, 512);
    c.save();
    if (ms >= 0) {
      // Compress the trajectory without reducing the distance travelled.
      const t = (ms / duration) * (sunk ? 1.36 : 0.96);
      const progress = ms / duration;
      const radius = strength * (1 - Math.exp(-4.4 * t));
      c.save();
      if (splash) c.scale(1, 0.54);
      c.strokeStyle = splash ? '#bffaff' : '#ffd991';
      for (const delay of [0, 0.15]) {
        if (radius <= delay) continue;
        c.globalAlpha = Math.max(0, 1 - progress * 1.5);
        c.lineWidth = 1 + 5 * c.globalAlpha;
        c.beginPath();
        c.arc(0, 0, (radius - delay) * 100, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();

      // Expanding smoke and foam remain behind the hot core.
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4;
        const x = Math.cos(a) * radius * 35;
        const y = Math.sin(a) * radius * 24 - t * (35 + i * 4);
        c.globalAlpha = 0.8 * (1 - progress);
        glow(c, x, y, 14 + radius * 25, splash ? '#ffffff' : '#4b4150', splash ? '#51d5fa88' : '#18243399');
      }
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = Math.max(0, 1 - progress * 3);
      glow(c, 0, 0, 130 * strength, '#fffccc', splash ? '#41cfff66' : '#ff521199');
      for (let i = 0; i < (sunk ? 16 : 8); i++) {
        const age = t - i * (sunk ? 0.034 : 0.012);
        if (age < 0 || age > 0.48) continue;
        const a = i * 2.4;
        const spread = 12 * strength + age * 55;
        c.globalAlpha = 1 - age / 0.48;
        glow(
          c,
          Math.cos(a) * spread,
          Math.sin(a) * spread * 0.8 - age * 53,
          22 + age * 40,
          splash ? '#efffff' : '#fff687',
          splash ? '#42cfff99' : '#ff3900',
        );
      }
      if (!splash) {
        c.globalCompositeOperation = 'source-over';
        for (const p of particles.slice(0, 12)) {
          c.save();
          c.globalAlpha = 1 - progress;
          c.translate(p.x * t * 0.7, p.y * t * 0.74 + 220 * t * t);
          c.rotate(t * p.width * 5);
          c.fillStyle = '#352d2a';
          c.fillRect(-4, -2, 8, 4);
          c.fillStyle = '#ffbd54';
          c.fillRect(-4, -2, 8, 1);
          c.restore();
        }
        c.globalCompositeOperation = 'lighter';
      }
      c.lineCap = 'round';
      for (const [i, p] of particles.entries()) {
        if (t >= p.life) continue;
        const tail = Math.max(0, t - (splash ? 0.023 : 0.057) * (1 - t / p.life));
        c.globalAlpha = 1 - (t / p.life) ** 2;
        c.lineWidth = p.width * c.globalAlpha;
        c.strokeStyle = splash ? '#b5faff' : i % 3 ? '#ff8c28' : '#fff690';
        c.beginPath();
        c.moveTo(p.x * tail, p.y * tail + 265 * tail * tail);
        c.lineTo(p.x * t, p.y * t + 265 * t * t);
        c.stroke();
      }
    }
    c.restore();
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
