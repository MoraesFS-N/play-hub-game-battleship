import { describe, expect, it } from 'vitest';
import { elevation } from './deck';

describe('mast projection', () => {
  for (const compact of [false, true]) {
    for (const horizontal of [false, true]) {
      it(`rises vertically (compact=${compact}, horizontal=${horizontal})`, () => {
        const [u, v] = elevation(horizontal, compact);
        const [x, y] = horizontal ? [u, v] : [-v, u];
        const [a, b, c, d] = compact ? [0.8, -0.18, 0.2, 0.68] : [0.66, -0.24, 0.34, 0.48];
        expect(a * x + c * y).toBeCloseTo(0);
        expect(b * x + d * y).toBeCloseTo(-1);
      });
    }
  }
});
