import type { Cell } from './placement';

export const cycleSeconds = 180;
export function daylight(seconds: number) {
  return (1 + Math.cos((seconds * Math.PI * 2) / cycleSeconds)) / 2;
}
export function lighting(scene: string | undefined, seconds: number) {
  return scene === 'cycle' ? daylight(seconds) : scene === 'night' ? 0 : 1;
}

export const launchDelay = 175,
  travel = 335,
  impactDelay = launchDelay + travel;
export type Salvo = { target: Cell; origin?: Cell; fired: number; size: number };

export function gunAngle(horizontal: boolean, tx: number, tz: number, station: number, rest: number) {
  const along = (horizontal ? tx : tz) - station;
  const across = horizontal ? tz : -tx;
  const turn = Math.atan2(-across, along) - rest;
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}
export let salvo: Salvo | undefined;
export function fire(value: Salvo) {
  salvo = value;
  waves.unshift(value);
  if (waves.length > 4) waves.pop();
}

export function coast() {
  const coast = document.createElement('div');
  coast.className = 'coast';
  coast.style.setProperty('--sweep-phase', -(performance.now() % 18000) + 'ms');
  coast.setAttribute('aria-hidden', 'true');
  coast.innerHTML = '<div class="headland"><i></i></div><div class="skerries"></div>';
  for (let i = 0; i < 3; i++) {
    const bird = document.createElement('span');
    bird.className = 'gull';
    bird.style.setProperty('--flap', 1.1 + 0.16 * i + 's');
    bird.style.setProperty('--offset', -6 - i * 1.4 - ((performance.now() / 1000) % 34) + 's');
    bird.style.top = [16, 24, 12][i] + '%';
    coast.append(bird);
  }
  return coast;
}

// Keep the most recent wave fronts alive across consecutive hits.
const waves: Salvo[] = [];
export function resetEffects() {
  waves.length = 0;
  salvo = undefined;
}
export function waveUniforms(now: number, out: Float32Array) {
  out.fill(0);
  waves.forEach(({ target, size, fired }, index) => {
    const age = (now - fired - impactDelay) / 1000;
    if (age <= 0 || age >= 2) return;
    out[index * 3] = (target.column + 0.5) / size;
    out[index * 3 + 1] = (target.row + 0.5) / size;
    out[index * 3 + 2] = age;
  });
}
export function panAt(x: number, width: number) {
  return width > 0 ? Math.max(-0.9, Math.min(0.9, (2 * x) / width - 1)) : 0;
}
export function lightning(seconds: number) {
  const elapsed = seconds % 31;
  const age = elapsed - (elapsed >= 21 ? 21 : elapsed >= 13 ? 13 : 4);
  return age < 0 ? 0 : Math.max(0, 1 - age / 0.65) ** 3;
}
export function sinkingProgress(elapsed: number) {
  const t = Math.min(1, Math.max(0, (elapsed - impactDelay) / 1450));
  return t * t * (3 - 2 * t);
}
