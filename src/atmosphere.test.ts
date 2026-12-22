import { expect, it } from 'vitest';
import {
  cycleSeconds,
  lighting,
  gunAngle,
  fire,
  impactDelay,
  waveUniforms,
  resetEffects,
  lightning,
  sinkingProgress,
  panAt,
} from './atmosphere';
it('alternates daylight only in the cycle preset', () => {
  expect(lighting('cycle', 0)).toBe(1);
  expect(lighting('cycle', cycleSeconds / 2)).toBeCloseTo(0);
  expect(lighting('cycle', cycleSeconds)).toBeCloseTo(1);
  expect(lighting('day', cycleSeconds / 2)).toBe(1);
  expect(lighting('night', 0)).toBe(0);
});
it('aims turrets in ship coordinates and takes the shortest arc', () => {
  expect(gunAngle(true, 2, 3, 2, 0)).toBeCloseTo(-Math.PI / 2);
  expect(gunAngle(false, 3, 2, 2, 0)).toBeCloseTo(Math.PI / 2);
  expect(gunAngle(true, -3, 0.01, 0, Math.PI)).toBeCloseTo(0);
});

it('keeps overlapping shots on the water until they dissipate', () => {
  const data = new Float32Array(12);
  for (let column = 0; column < 2; column++)
    fire({ target: { row: 2, column }, size: 10, fired: column * 250 });
  waveUniforms(impactDelay + 500, data);
  expect(data[2]).toBe(0.25);
  expect(data[5]).toBe(0.5);
  expect(data[1]).toBe(0.25);
  waveUniforms(impactDelay + 2250, data);
  expect(data.every((x) => x === 0)).toBe(true);
  resetEffects();
  waveUniforms(impactDelay + 500, data);
  expect(data.every((x) => x === 0)).toBe(true);
});
it('delays flooding until impact and settles after sinking', () => {
  expect(sinkingProgress(impactDelay)).toBe(0);
  expect(sinkingProgress(impactDelay + 725)).toBe(0.5);
  expect(sinkingProgress(impactDelay + 2000)).toBe(1);
});
it('synchronizes storm highlights and pans toward projected targets', () => {
  expect(lightning(4)).toBe(1);
  expect(lightning(35)).toBe(1);
  expect(lightning(5)).toBe(0);
  expect(panAt(50, 200)).toBe(-0.5);
  expect(panAt(150, 200)).toBe(0.5);
  expect(panAt(0, 0)).toBe(0);
});
