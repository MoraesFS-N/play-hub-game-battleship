import { impactDelay } from './atmosphere';
import { impact, motionPhase } from './effects';
import { standard, flags, paints, type Livery } from './livery';
import { canPlace, shipCells, type Ship, type Cell } from './placement';
import { coordinate, damage, type Shot } from './tactical';
import type { Match, RevealedShip } from './match';
import { controls } from './camera';
import type { VisibleShip } from './fleet3d';
import { deck } from './deck';
import { createSea } from './sea';
import carrier from './assets/ships/03-porta-avioes.svg';
import frigate from './assets/ships/01-fragata.svg';
import submarine from './assets/ships/05-submarino.svg';
import destroyer from './assets/ships/02-destroyer.svg';
import hovercraft from './assets/ships/04-hovercraft.svg';
export const models = [carrier, frigate, submarine, destroyer, hovercraft];
const sea = createSea();
const loadFleet = import('./fleet3d').then((module) => module.renderer()).catch(() => undefined);
type Frame = {
  root: HTMLElement;
  match: Match;
  colors: Livery;
  horizontal: boolean;
  busy: boolean;
  newShot?: Shot;
  lastImpact?: string;
  launchFrom?: number;
};
let angled = true;
try {
  angled = localStorage.getItem('naval-view') !== 'top';
} catch {
  /* Session only */
}
export function board(
  { root, match, colors, horizontal, busy, newShot, lastImpact, launchFrom }: Frame,
  size: number,
  ships: Ship[],
  sunkOpponentShips: RevealedShip[],
  occupied: Set<string>,
  incoming: Shot[],
  outgoing: Shot[],
  sharedShots: boolean,
  clickable: boolean,
  click: (row: number, column: number) => void,
): HTMLElement {
  const previous = root.querySelector<HTMLElement>('.map');
  const key = [size, match.options?.roundId ?? match.id, match.state.phase === 'SETUP'].join('/');
  const reuse = previous?.dataset.board === key && match.state.phase !== 'SETUP';
  if (!reuse) previous?.remove();
  const wrapper = reuse ? previous : document.createElement('section');
  wrapper.dataset.board = key;
  const grid = reuse ? wrapper.querySelector<HTMLElement>('.board')! : document.createElement('div');
  const buttons = Array.from(grid.querySelectorAll<HTMLButtonElement>('.cell'));
  if (reuse) {
    grid
      .querySelectorAll('.aim,.valid,.invalid')
      .forEach((el) => el.classList.remove('aim', 'valid', 'invalid'));
    grid.querySelectorAll('.ship-overlay,.flotsam,.smoke').forEach((el) => el.remove());
    grid.querySelectorAll('.shot-mark.latest').forEach((el) => {
      el.classList.remove('latest');
      el.querySelector('.corners')?.remove();
    });
  } else {
    wrapper.className = 'panel';

    grid.className = 'board';
    const sky = document.createElement('div');
    sky.className = 'sky';
    sky.setAttribute('aria-hidden', 'true');
    sky.innerHTML = '<i class="patrol"></i><i class="patrol wing"></i><i class="bolt"></i>';
    const now = performance.now();
    wrapper.style.setProperty('--sky-phase', -(now % 31000) + 'ms');
    wrapper.style.setProperty('--flight-phase', -(now % 37000) + 'ms');
    wrapper.append(sea, sky);
    wrapper.style.setProperty('--strike', impactDelay + 'ms');
    grid.style.gridTemplateColumns = `var(--axis) repeat(${size},minmax(0,1fr))`;
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', 'Oceano compartilhado');
    grid.style.gridTemplateRows = `var(--axis) repeat(${size},minmax(0,1fr))`;
    const corner = document.createElement('span');
    corner.className = 'north';
    corner.style.gridColumn = '1';
    corner.style.gridRow = '1';
    grid.append(corner);
    for (let column = 0; column < size; column++) {
      const label = document.createElement('span');
      label.className = 'axis';
      label.style.gridColumn = String(column + 2);
      label.style.gridRow = '1';
      label.appendChild(document.createElement('b')).textContent = String.fromCharCode(65 + column);
      grid.append(label);
    }
  }
  const aim = (cell?: Cell) => {
    grid
      .querySelectorAll('.aim,.valid,.invalid')
      .forEach((el) => el.classList.remove('aim', 'valid', 'invalid'));
    const readout = root.querySelector<HTMLElement>('.coordinate')!;
    const warning = root.querySelector<HTMLElement>('.warning')!;
    readout.textContent = cell ? coordinate(cell) : '––';
    warning.textContent = '';
    if (!cell) return;
    const x = String(cell.column + 2),
      y = String(cell.row + 2);
    grid.querySelectorAll<HTMLElement>('.axis').forEach((el) => {
      el.classList.toggle('aim', el.style.gridColumn === x || el.style.gridRow === y);
    });
    if (match?.state.phase === 'SETUP' && ships.length < match.rules.fleet.length) {
      const candidate = { start: cell, horizontal, length: match.rules.fleet[ships.length] };
      const fits = canPlace(candidate, ships, size);
      if (!fits) warning.textContent = 'Posição inválida';
      for (const c of shipCells(candidate)) {
        if (c.column < size && c.row < size)
          buttons[c.row * size + c.column].classList.add(fits ? 'valid' : 'invalid');
      }
    } else if (sharedShots && occupied.has(`${cell.row},${cell.column}`)) {
      warning.textContent = 'Risco de fogo amigo';
    }
  };

  const resultName = (shot: Shot) =>
    shot.result === 'MISS' ? 'água' : shot.result === 'SUNK' ? 'navio afundado' : 'acerto';
  const markers = new Map(
    Array.from(grid.querySelectorAll<HTMLElement>('[data-shot]'), (el) => [el.dataset.shot, el]),
  );
  const shotsByCell = (shots: Shot[]) => new Map(shots.map((shot) => [coordinate(shot.cell), shot]));
  const ours = shotsByCell(outgoing),
    theirs = shotsByCell(incoming);
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++) {
      if (!reuse && column === 0) {
        const label = document.createElement('span');
        label.className = 'axis';
        label.style.gridColumn = '1';
        label.style.gridRow = String(row + 2);
        label.appendChild(document.createElement('b')).textContent = String(row + 1);
        grid.append(label);
      }
      const key = `${row},${column}`,
        ownShot = ours.get(coordinate({ row, column })),
        enemyShot = theirs.get(coordinate({ row, column })),
        selected = occupied.has(key);
      const button = buttons[row * size + column] ?? document.createElement('button');
      button.type = 'button';
      button.className = `cell${selected ? ' occupied' : ''}`;
      button.style.gridColumn = String(column + 2);
      button.style.gridRow = String(row + 2);
      const shots = [ownShot, enemyShot].filter((shot): shot is Shot => !!shot);
      const descriptions = [selected ? 'seu navio' : '', ...new Set(shots.map(resultName))].filter(Boolean);
      button.setAttribute(
        'aria-label',
        `${String.fromCharCode(65 + column)}${row + 1}, ${descriptions.join(', ') || 'não atingida'}`,
      );
      button.disabled = !clickable || !!ownShot || (sharedShots && !!enemyShot) || busy;
      if (!reuse) buttons.push(button);
      button.onpointerenter = button.onfocus = button.disabled ? null : () => aim({ row, column });
      button.onpointerleave = button.onblur = () => aim();
      button.onclick = () => click(row, column);
      if (!reuse) grid.append(button);
      if (shots.length) {
        const latest = coordinate({ row, column }) === lastImpact;
        const old = markers.get(key);
        const mark = old ?? document.createElement('span');
        mark.dataset.shot = key;
        mark.className = `shot-mark ${shots.some((shot) => shot.result !== 'MISS') ? 'hit' : 'miss'}`;
        mark.style.gridColumn = String(column + 2);
        mark.style.gridRow = String(row + 2);
        mark.setAttribute('aria-hidden', 'true');
        if (latest) mark.classList.add('latest');
        if (!old || latest)
          mark.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true">
          <path class="outline" d="M6 6L34 34M34 6L6 34"/>
          <path class="ink" d="M6 6L34 34M34 6L6 34"/>
          ${latest ? '<path class="corners" d="M2 11V2H11M29 2H38V11M38 29V38H29M11 38H2V29"/>' : ''}
        </svg>`;
        if (latest) button.setAttribute('aria-label', button.getAttribute('aria-label') + ', último disparo');
        button.title = button.getAttribute('aria-label')!;
        button.onpointerenter = () => {
          aim({ row, column });
          root.querySelector<HTMLElement>('.warning')!.textContent = resultName(shots[0]);
        };
        if (!old) grid.append(mark);
        if (newShot && newShot.cell.row === row && newShot.cell.column === column)
          impact(
            mark,
            newShot.result,
            ownShot
              ? ships.find(
                  (s, i) =>
                    i % models.length !== 0 &&
                    i % models.length !== 2 &&
                    !damage(s, incoming, outgoing, sharedShots).every(Boolean),
                )
              : undefined,
            size,
            newShot.cell,
          );
      }
    }

  const visible: VisibleShip[] = [];
  const displayed = [
    ...ships.map((ship, modelIndex) => ({ ship, modelIndex, revealed: false })),
    ...sunkOpponentShips.map(({ ship, modelIndex }) => ({ ship, modelIndex, revealed: true })),
  ];
  displayed.forEach(({ ship, modelIndex, revealed }) => {
    const overlay = document.createElement('span');
    overlay.className = `ship-overlay${revealed ? ' revealed' : ''}`;
    overlay.style.gridColumn = `${ship.start.column + 2} / span ${ship.horizontal ? ship.length : 1}`;
    overlay.style.gridRow = `${ship.start.row + 2} / span ${ship.horizontal ? 1 : ship.length}`;
    const image = document.createElement('img');
    image.src = models[modelIndex % models.length];
    image.alt = '';
    image.draggable = false;
    const vessel = document.createElement('span');
    vessel.className = 'vessel';
    if (!ship.horizontal) vessel.classList.add('vertical');
    if (image.getAttribute('src') === submarine) vessel.classList.add('submarine');
    if (launchFrom !== undefined && modelIndex >= launchFrom) {
      overlay.classList.add('launch');
      overlay.style.animationDelay = (modelIndex - launchFrom) * 75 + 'ms';
    }
    const damageMap = damage(ship, incoming, outgoing, sharedShots);
    if (revealed || (match?.state.fleet.length && damageMap.every(Boolean))) {
      vessel.classList.add('wreck');
      if (
        newShot?.result === 'SUNK' &&
        shipCells(ship).some((c) => coordinate(c) === coordinate(newShot!.cell))
      ) {
        overlay.classList.add('sinking');
      }
    }
    motionPhase(vessel, 3450 + modelIndex * 320, modelIndex * 1190);
    const livery = revealed ? (match?.options?.opponentLivery ?? standard) : colors;
    image.className = 'profile';
    const pennant = document.createElement('i');
    pennant.className = 'pennant';
    pennant.style.background = flags[livery.flag][1];
    if (livery.paint !== 'steel') {
      const tint = document.createElement('i');
      tint.className = 'tint';
      tint.style.background = paints[livery.paint][1];
      tint.style.maskImage = 'url(' + image.src + ')';
      vessel.append(tint);
    }
    const model = modelIndex % models.length;
    visible.push({
      livery,
      ship,
      model,
      damage: damageMap,
      revealed,
      sunk: vessel.classList.contains('wreck'),
      sinking: overlay.classList.contains('sinking'),
    });
    if (vessel.classList.contains('wreck')) {
      const debris = document.createElement('span');
      debris.className = 'flotsam';
      debris.style.gridArea = overlay.style.gridArea;
      debris.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < ship.length * 2; i++) {
        const piece = document.createElement('i');
        piece.style.left = 5 + ((i * 37 + model * 13) % 87) + '%';
        piece.style.top = 8 + ((i * 53 + model * 19) % 78) + '%';
        motionPhase(piece, 3400 + i * 230, i * 870);
        debris.append(piece);
      }
      if (overlay.classList.contains('sinking')) debris.classList.add('surfacing');
      grid.append(debris);
    }
    if (overlay.classList.contains('sinking')) {
      const bubbles = document.createElement('span');
      bubbles.className = 'bubbles';
      bubbles.style.gridArea = overlay.style.gridArea;
      bubbles.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 18; i++) {
        const bubble = document.createElement('i');
        bubble.style.cssText =
          'left:' +
          Math.random() * 90 +
          '%;top:' +
          Math.random() * 90 +
          '%;animation-delay:' +
          (impactDelay + Math.random() * 660) +
          'ms';
        bubble.style.setProperty('--drift', (Math.random() - 0.5) * 38 + 'px');
        bubble.style.width = bubble.style.height = 3 + Math.random() * 8 + 'px';
        bubbles.append(bubble);
      }
      grid.append(bubbles);
      window.setTimeout(() => bubbles.remove(), 2500);
    }
    const picture = document.createElement('picture');
    const compact = document.createElement('source');
    compact.media = '(max-width: 600px)';
    compact.srcset = deck(model, ship.length, ship.horizontal, true, livery);
    const perspective = new Image();
    perspective.alt = '';
    perspective.draggable = false;
    perspective.src = deck(model, ship.length, ship.horizontal, false, livery);
    picture.append(compact, perspective);
    vessel.append(image, picture, pennant);
    overlay.setAttribute('aria-hidden', 'true');
    overlay.append(vessel);
    grid.append(overlay);
    if (!revealed && damageMap.some(Boolean) && !damageMap.every(Boolean)) {
      const damaged = shipCells(ship).filter((_, i) => damageMap[i]);
      const wear = damaged.length / ship.length;
      for (const [index, cell] of damaged.entries()) {
        const smoke = document.createElement('span');
        smoke.className = wear >= 0.5 ? 'smoke severe' : 'smoke';
        smoke.setAttribute('aria-hidden', 'true');
        smoke.style.gridRow = String(cell.row + 2);
        smoke.style.gridColumn = String(cell.column + 2);
        smoke.style.setProperty('--heat', String(wear));
        smoke.style.setProperty('--flicker', -(index * 113 + model * 71) + 'ms');
        smoke.innerHTML = '<i></i><i></i><i></i>';
        if (wear >= 0.4) smoke.insertAdjacentHTML('beforeend', '<b></b><b></b>');
        grid.append(smoke);
      }
    }
  });
  void loadFleet.then((mount) => {
    if (grid.isConnected) mount?.(grid, size, visible);
  });
  if (reuse) return wrapper;
  const viewport = document.createElement('div');
  viewport.className = 'ocean-view';
  viewport.append(grid);
  const views = document.createElement('div');
  views.className = 'views';
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', 'Vista do tabuleiro');
  views.innerHTML = `
    <button type="button"><svg viewBox="0 0 24 20" aria-hidden="true"><path d="M1 8 16 2 23 12 8 18Z M5 13 20 7 M9 5 16 15"/></svg>Inclinada</button>
    <button type="button"><svg viewBox="0 0 24 20" aria-hidden="true"><path d="M4 2H20V18H4Z M12 2V18 M4 10H20"/></svg>De cima</button>`;
  const [tilt, top] = Array.from(views.querySelectorAll('button'));
  function setView(value: boolean) {
    angled = value;
    document.body.classList.toggle('angled', angled);
    tilt.setAttribute('aria-pressed', String(angled));
    top.setAttribute('aria-pressed', String(!angled));
  }
  setView(angled);
  for (const button of [tilt, top]) {
    button.onclick = () => {
      setView(button === tilt);
      try {
        localStorage.setItem('naval-view', angled ? 'angled' : 'top');
      } catch {
        /* Session-only preference. */
      }
    };
  }
  const { frame, panel } = controls(viewport, grid);
  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.append(views, panel);
  wrapper.append(toolbar, frame);
  const legend = document.createElement('p');
  legend.className = 'hint legend';
  legend.innerHTML =
    '<span class="legend-item"><i></i> Sua frota</span> <span class="legend-item"><span class="legend-x hit" aria-hidden="true">✕</span> Acerto</span><span class="legend-item"><span class="legend-x miss" aria-hidden="true">✕</span> Água</span>';
  wrapper.append(legend);
  return wrapper;
}
