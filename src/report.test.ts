import { it, expect } from 'vitest';
import { statistics } from './report';
it('conta fogo amigo e sobreposição sem duplicar disparos', () => {
  const ship = { start: { row: 0, column: 0 }, length: 2, horizontal: true };
  expect(
    statistics([ship], {
      opponent: [ship],
      seconds: 1,
      shots: [
        { mine: true, result: 'HIT', cell: ship.start },
        { mine: false, result: 'SUNK', cell: { row: 0, column: 1 } },
      ],
    }),
  ).toEqual({ shots: 1, friendly: 1, best: 1, accuracy: 100, lost: 1, destroyed: 1 });
});
