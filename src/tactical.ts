import { shipCells, type Cell, type Ship } from './placement';

export type Shot = { cell: Cell; result: 'MISS' | 'HIT' | 'SUNK' };
export const coordinate = ({ row, column }: Cell) => String.fromCharCode(65 + column) + (row + 1);

export function damage(ship: Ship, incoming: Shot[], outgoing: Shot[], shared: boolean) {
  const shots = shared ? incoming.concat(outgoing) : incoming;
  const hits = new Set(shots.filter((s) => s.result !== 'MISS').map((s) => coordinate(s.cell)));
  return shipCells(ship).map((cell) => hits.has(coordinate(cell)));
}

export function report(shots: Shot[], own: Ship[], shared: boolean, received: boolean) {
  const hits = shots.filter((s) => s.result !== 'MISS');
  const sunk = shots.some((s) => s.result === 'SUNK');
  const friendly =
    shared &&
    !received &&
    hits.some((s) => own.some((ship) => shipCells(ship).some((c) => coordinate(c) === coordinate(s.cell))));
  const result = sunk ? 'Navio afundado' : hits.length ? 'Acerto' : 'Água';
  if (shots.length > 1) {
    return [`${shots.length} disparos recebidos`, `Acertos: ${hits.length}`, sunk && result]
      .filter(Boolean)
      .join(' · ');
  }
  return [coordinate(shots[0].cell), friendly && 'Fogo amigo', result].filter(Boolean).join(' · ');
}
