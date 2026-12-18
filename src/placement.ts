export interface Cell { row: number; column: number }
export interface Ship { start: Cell; horizontal: boolean; length: number }
export function shipCells(ship: Ship): Cell[] {
  return Array.from({ length: ship.length }, (_, i) => ({ row: ship.start.row + (ship.horizontal ? 0 : i), column: ship.start.column + (ship.horizontal ? i : 0) }));
}
export function canPlace(ship: Ship, existing: Ship[], size: number): boolean {
  const cells = shipCells(ship);
  const used = new Set(existing.flatMap(shipCells).map(c => `${c.row},${c.column}`));
  return cells.every(c => c.row >= 0 && c.column >= 0 && c.row < size && c.column < size && !used.has(`${c.row},${c.column}`));
}
