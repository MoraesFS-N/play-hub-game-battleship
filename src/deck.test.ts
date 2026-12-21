import { describe, expect, it } from 'vitest';
import { deck, elevation } from './deck';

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

it('separates cached paint and flag for each fleet', () => {
  const custom = deck(0, 5, true, false, { paint: 'jade', flag: 'gold' });
  expect(decodeURIComponent(custom)).toContain('#24ac8b');
  expect(decodeURIComponent(custom)).toContain('#ffcf35');
  expect(deck(0, 5, true, false)).not.toBe(custom);
});
