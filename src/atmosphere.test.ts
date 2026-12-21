import { expect, it } from 'vitest';
import { cycleSeconds, lighting, gunAngle } from './atmosphere';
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
