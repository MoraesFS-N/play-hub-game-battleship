import type { Shot } from './tactical';

// Keep continuous animations in phase when a new projection rebuilds the board.
export function motionPhase(element: HTMLElement, duration: number, offset: number) {
  element.style.setProperty('--period', duration + 'ms');
  element.style.setProperty('--phase', -((performance.now() + offset) % duration) + 'ms');
}

export function impact(mark: HTMLElement, result: Shot['result']) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const splash = result === 'MISS';
  const burst = document.createElement('span');
  burst.className = 'impact ' + result.toLowerCase();
  burst.style.gridArea = mark.style.gridArea;
  burst.setAttribute('aria-hidden', 'true');
  mark.classList.add('fresh');
  mark.after(burst);
  const count = result === 'SUNK' ? 22 : 14;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    const angle = (Math.PI * 2 * i) / count;
    const speed = 0.5 + (i % 4) * 0.22;
    const dx = Math.cos(angle) * speed;
    const dy = Math.sin(angle) * speed * (splash ? 0.45 : 1) - (splash ? 1.25 : 0.55);
    burst.append(p);
    const frames = Array.from({ length: 13 }, (_, step) => {
      const t = step / 12;
      return {
        transform: `translate(${dx * t * 1100}%, ${(dy * t + t * t * 1.45) * 850}%) scale(${1 - t * t})`,
        opacity: Math.min(1, (1 - t) * 3),
      };
    });
    p.animate(frames, { duration: 550 + (i % 5) * 65, fill: 'forwards' });
  }
  window.setTimeout(() => burst.remove(), 1000);
}
