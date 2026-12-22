import { canPlace, shipCells, type Ship } from './placement';

// Capture on the handle so a drag can continue over adjacent buttons or off the grid.
export function enableDrag(
  layout: HTMLElement,
  size: number,
  ships: Ship[],
  next: Ship | undefined,
  drop: (index: number, ship: Ship | null) => void,
) {
  const cells = Array.from(layout.querySelectorAll<HTMLButtonElement>('.cell'));
  const indexAt = (x: number, y: number) =>
    cells.indexOf(document.elementFromPoint(x, y) as HTMLButtonElement);
  const handles = new Map<HTMLElement, { index: number; offset: number }>();
  for (const [i, ship] of ships.entries()) {
    shipCells(ship).forEach(({ row, column }, offset) =>
      handles.set(cells[row * size + column], { index: i, offset }),
    );
  }
  layout.querySelectorAll<HTMLElement>('.roster li').forEach((item, i) => {
    if (ships[i] || (i === ships.length && next)) handles.set(item, { index: i, offset: 0 });
  });
  for (const [handle, { index, offset }] of handles) {
    handle.classList.add('handle');
    handle.title = 'Arraste para posicionar';
    handle.ondragstart = () => false;
    handle.onpointerdown = (start) => {
      if (start.button !== 0 || !start.isPrimary) return;
      const ship = ships[index] ?? next!;
      const others = ships.filter((_, i) => i !== index);
      const clear = () => cells.forEach((c) => c.classList.remove('valid', 'invalid'));
      let moved = false;
      function preview(event: PointerEvent) {
        const target = indexAt(event.clientX, event.clientY);
        clear();
        if (target < 0) return null;
        const row = Math.floor(target / size) - (ship.horizontal ? 0 : offset);
        const column = (target % size) - (ship.horizontal ? offset : 0);
        const candidate = { ...ship, start: { row, column } };
        const valid = canPlace(candidate, others, size);
        for (const cell of shipCells(candidate)) {
          if (cell.row >= 0 && cell.row < size && cell.column >= 0 && cell.column < size)
            cells[cell.row * size + cell.column].classList.add(valid ? 'valid' : 'invalid');
        }
        return valid ? candidate : null;
      }
      handle.setPointerCapture(start.pointerId);
      handle.onpointermove = (event) => {
        if (!moved && Math.hypot(start.clientX - event.clientX, start.clientY - event.clientY) < 5) return;
        moved = true;
        preview(event);
      };
      handle.onpointerup = (event) => {
        if (moved) drop(index, preview(event));
      };
      handle.onlostpointercapture = () => {
        handle.onpointermove = handle.onpointerup = null;
        if (moved) clear();
      };
    };
  }
}
