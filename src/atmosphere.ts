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
}

export function coast() {
  const coast = document.createElement('div');
  coast.className = 'coast';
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
