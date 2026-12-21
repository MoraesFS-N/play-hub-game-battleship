import type { Shot } from './tactical';

// Keep continuous animations in phase when a new projection rebuilds the board.
export function motionPhase(element: HTMLElement, duration: number, offset: number) {
  element.style.setProperty('--period', duration + 'ms');
  element.style.setProperty('--phase', -((performance.now() + offset) % duration) + 'ms');
}

const flight = 130;

export function impact(mark: HTMLElement, result: Shot['result']) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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
  const duration = sunk ? 720 : 520;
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

  function glow(c: CanvasRenderingContext2D, x: number, y: number, radius: number, core: string, rim: string) {
    const paint = c.createRadialGradient(x, y, 0, x, y, radius);
    paint.addColorStop(0, core);
    paint.addColorStop(0.55, rim);
    paint.addColorStop(1, 'transparent');
    c.fillStyle = paint;
    c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }

  const start = performance.now();
  function draw(now: number) {
    const ms = now - start - flight;
    if (ms >= duration || !burst.isConnected) {
      burst.remove();
      return;
    }
    const c = ctx!;
    c.clearRect(-256, -256, 512, 512);
    c.save();
    if (ms < 0) {
      // The projectile accelerates into the center of the selected square.
      const distance = 1 - Math.pow(1 + ms / flight, 2);
      c.translate(68 * distance, -180 * distance);
      c.rotate(0.36);
      const trail = c.createLinearGradient(0, -65, 0, 0);
      trail.addColorStop(0, '#fff0');
      trail.addColorStop(1, '#ffdf76');
      c.fillStyle = trail;
      c.fillRect(-3, -65, 6, 65);
      c.fillStyle = '#142639';
      c.strokeStyle = '#fff3ba';
      c.lineWidth = 2;
      c.beginPath();
      c.ellipse(0, 0, 7, 12, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#ffc350';
      c.fillRect(-6, 1, 12, 3);
    } else {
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
