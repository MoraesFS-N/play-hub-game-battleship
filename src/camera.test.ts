import { it, expect } from 'vitest';
import { projection } from './camera';
it('fits every corner and keeps the mast vertical at all bearings', () => {
  for (let t = -180; t <= 180; t += 5)
    for (const lift of [32, 46, 59, 76]) {
      const { a, b, c, d, h, dx, dy } = projection(t, lift);
      expect(Math.abs(a) + Math.abs(c)).toBeCloseTo(1);
      expect(Math.abs(b) + Math.abs(d)).toBeCloseTo(h);
      expect(a * dx + c * dy).toBeCloseTo(0);
      expect(b * dx + d * dy).toBeLessThan(0);
    }
});
