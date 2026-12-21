import { describe, it, expect } from 'vitest';
import { canPlace, randomFormation } from './placement';
describe('posicionamento', () => {
  const ship = { start: { row: 0, column: 0 }, horizontal: true, length: 5 };
  it('permite adjacência e rejeita sobreposição e borda', () => {
    expect(canPlace({ ...ship, start: { row: 1, column: 0 } }, [ship], 10)).toBe(true);
    expect(canPlace({ ...ship, start: { row: 0, column: 4 } }, [ship], 10)).toBe(false);
    expect(canPlace({ ...ship, start: { row: 9, column: 9 } }, [], 10)).toBe(false);
  });
});

it('gera formações válidas para o treino', () => {
  const fleet = [5, 4, 3, 3, 2];
  const ships = randomFormation(10, fleet);
  expect(ships.map((ship) => ship.length)).toEqual(fleet);
  ships.forEach((ship, i) => expect(canPlace(ship, ships.slice(0, i), 10)).toBe(true));
});
