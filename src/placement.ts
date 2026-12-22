export interface Cell {
  row: number;
  column: number;
}
export interface Ship {
  start: Cell;
  horizontal: boolean;
  length: number;
}
export function shipCells(ship: Ship): Cell[] {
  return Array.from({ length: ship.length }, (_, i) => ({
    row: ship.start.row + (ship.horizontal ? 0 : i),
    column: ship.start.column + (ship.horizontal ? i : 0),
  }));
}
export function canPlace(ship: Ship, existing: Ship[], size: number): boolean {
  const cells = shipCells(ship);
  const used = new Set(existing.flatMap(shipCells).map((c) => `${c.row},${c.column}`));
  return cells.every(
    (c) =>
      c.row >= 0 && c.column >= 0 && c.row < size && c.column < size && !used.has(`${c.row},${c.column}`),
  );
}

// Each ship gets a unique row (or column), so even a full PRO fleet fits.
export function randomFormation(size: number, fleet: number[]): Ship[] {
  const lanes = Array.from({ length: size }, (_, i) => i);
  const horizontal = Math.random() < 0.5;
  return fleet.map((length) => {
    const [lane] = lanes.splice(Math.floor(Math.random() * lanes.length), 1);
    const offset = Math.floor(Math.random() * (size - length + 1));
    const start = horizontal ? { row: lane, column: offset } : { row: offset, column: lane };
    return { start, length, horizontal };
  });
}
