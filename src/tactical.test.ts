import { expect, it } from 'vitest';
import { damage, report, type Shot } from './tactical';

const ship = { start: { row: 0, column: 1 }, horizontal: false, length: 2 };
const first: Shot = { cell: ship.start, result: 'HIT' };
const second: Shot = { cell: { row: 1, column: 1 }, result: 'SUNK' };

it('mostra danos de ambos na grade compartilhada e preserva partidas antigas', () => {
  expect(damage(ship, [first], [second], true)).toEqual([true, true]);
  expect(damage(ship, [first], [second], false)).toEqual([true, false]);
});
it('distingue fogo amigo de um tiro recebido', () => {
  expect(report([second], [ship], true, false)).toBe('B2 · Fogo amigo · Navio afundado');
  expect(report([first], [ship], true, true)).toBe('B1 · Acerto');
  expect(report([first], [ship], false, false)).toBe('B1 · Acerto');
});
it('resume disparos recebidos juntos sem supor a ordem', () => {
  expect(report([second, first], [ship], true, true)).toBe(
    '2 disparos recebidos · Acertos: 2 · Navio afundado',
  );
});
