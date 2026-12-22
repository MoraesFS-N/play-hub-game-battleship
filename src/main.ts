import { customize, standard, flags, paints, type Livery } from './livery';
import { impactDelay, lighting, resetEffects } from './atmosphere';
import { controls } from './camera';
import { soundControl, weatherSound } from './sound';
import type { VisibleShip } from './fleet3d';
import { isGameManifest, readBridgeMessage, sendBridgeMessage } from '@play-hub/game-sdk';
import { randomFormation, canPlace, shipCells, type Ship, type Cell } from './placement';
import carrier from './assets/ships/03-porta-avioes.svg';
import frigate from './assets/ships/01-fragata.svg';
import submarine from './assets/ships/05-submarino.svg';
import destroyer from './assets/ships/02-destroyer.svg';
import hovercraft from './assets/ships/04-hovercraft.svg';
import './style.css';
import { deck } from './deck';
import { enableDrag } from './drag';
import { followMatch, type SocketGrant } from './live';
import { createSea } from './sea';
import { impact, motionPhase } from './effects';

import { coordinate, damage, report, type Shot } from './tactical';

let stopLive: (() => void) | undefined;
let live = false;
function showConnection(connected: boolean) {
  live = connected;
  const label = root.querySelector('.sync');
  if (label) label.textContent = live ? '● Ao vivo' : '↻ Sincronizando';
}

type RevealedShip = { ship: Ship; modelIndex: number };
type Match = {
  options?: {
    scene: string;
    turnSeconds: number;
    remainingMs: number | null;
    roundId: string;
    rematch: 'NONE' | 'SENT' | 'RECEIVED';
    livery: Livery;
    opponentLivery: Livery;
  };
  id: string;
  revision: number;
  rules: { boardSize: number; fleet: number[]; rulesVersion?: number };
  state: {
    phase: 'SETUP' | 'IN_PROGRESS' | 'FINISHED';
    yourTurn: boolean;
    winner: boolean;
    fleet: Ship[];
    outgoing: Shot[];
    incoming: Shot[];
    opponentReady: boolean;
    sunkOpponentShips?: RevealedShip[];
    draw?: boolean;
  };
};
class RevisionConflict extends Error {}
const models = [carrier, frigate, submarine, destroyer, hovercraft];
const names = ['Porta-aviões', 'Encouraçado', 'Submarino', 'Cruzador', 'Destroier'];
const shared = (game: Match) => (game.rules.rulesVersion ?? 0) >= 2;
let connectionError = '';
const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('Elemento principal ausente');
const root: HTMLElement = app;
const sea = createSea();
const loadFleet = import('./fleet3d').then((module) => module.renderer()).catch(() => undefined);
let match: Match | null = null;
let matchId = '',
  ticket = '';
let ships: Ship[] = [];
let horizontal = true,
  busy = false;
let message = 'Aguardando o portal iniciar a partida...';
let initialized = false;
let popupTimer: number | undefined;
let popupElement: HTMLElement | null = null;
let refreshing = false;
let practice = false;
let practiceTimer: number | undefined;
const botTurn = () => practice && match?.state.phase === 'IN_PROGRESS' && !match.state.yourTurn;

function schedulePractice(): void {
  if (!practice || !ticket) return;
  window.clearTimeout(practiceTimer);
  if (connectionError || botTurn()) {
    practiceTimer = window.setTimeout(() => void refresh(), connectionError ? 3000 : 2000);
  }
}
function showShotResult(shots: Shot[], game: Match, received: boolean): void {
  const result = shots.some((s) => s.result !== 'MISS') ? 'hit' : 'miss';
  if (popupTimer !== undefined) window.clearTimeout(popupTimer);
  popupElement?.remove();
  const notice = document.createElement('div');
  notice.className = `shot-popup ${result}`;
  notice.setAttribute('role', 'status');
  notice.textContent = report(shots, game.state.fleet, shared(game), received);
  document.body.append(notice);
  popupElement = notice;
  popupTimer = window.setTimeout(() => {
    notice.remove();
    if (popupElement === notice) popupElement = null;
    popupTimer = undefined;
  }, 2000);
}
let angled = true;
let scene = 'day';
try {
  angled = localStorage.getItem('naval-view') !== 'top';
  scene = localStorage.getItem('naval-scene') || 'day';
} catch {
  /* Storage can be disabled. */
}
let newShot: Shot | undefined;
let lastImpact: string | undefined;
function updateLighting() {
  if (document.body.dataset.scene !== 'cycle') return;
  const sun = lighting('cycle', performance.now() / 1000);
  document.body.style.setProperty('--brightness', String(0.56 + sun * 0.44));
  document.body.style.setProperty('--coast-light', String(0.65 + sun * 0.35));
  document.body.style.setProperty('--hue', 20 - 20 * sun - 27 * Math.sin(sun * Math.PI) + 'deg');
}
window.setInterval(updateLighting, 1000);
let launchFrom: number | undefined;

async function request<T = Match>(path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'X-Game-Ticket': ticket };
  if (body) {
    const csrf = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
    if (!csrf.ok) throw new Error('Sua sessão expirou.');
    const token = (await csrf.json()) as { headerName: string; token: string };
    headers[token.headerName] = token.token;
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch('/api/battleship/' + (practice ? 'practice/' : 'game/') + matchId + path, {
    credentials: 'same-origin',
    headers,
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  });
  if (response.status === 409) throw new RevisionConflict('A partida mudou. Atualizando o tabuleiro.');
  if (response.status === 401 || response.status === 403) {
    if (practice) {
      ticket = '';
      throw new Error('Treino expirado. Volte ao catálogo e inicie outro.');
    }
    throw new Error('Sua sessão ou ingresso expirou. Volte à sala e entre novamente.');
  }
  if (!response.ok) throw new Error('Não foi possível concluir a jogada. Tente novamente.');
  return (await response.json()) as T;
}
let colors = standard;
let deadline = 0;
let clockTimer: number | undefined;
function receive(next: Match) {
  if (!match || next.options?.roundId !== match.options?.roundId) {
    ships = [];
    resetEffects();
    lastImpact = undefined;
    newShot = undefined;
    popupElement?.remove();
    colors = next.options?.livery ?? standard;
  }
  if (next.state.fleet.length && next.options) colors = next.options.livery;
  deadline = performance.now() + (next.options?.remainingMs ?? 0);
  match = next;
}
function countdown(status: HTMLElement) {
  const timer = document.createElement('b');
  timer.className = 'turn-clock';
  timer.setAttribute('role', 'timer');
  status.append(timer);
  function tick() {
    const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    timer.textContent = left ? left + ' s' : 'Tempo esgotado';
    timer.classList.toggle('urgent', left <= 5);
    clockTimer = window.setTimeout(tick, left ? 200 : 1200);
    if (!left && !document.hidden) void refresh();
  }
  tick();
}
async function vote(cancel: boolean) {
  if (!match || busy) return;
  busy = true;
  message = '';
  render();
  try {
    receive(await request('/rematch', { expectedRevision: match.revision, cancel }));
  } catch {
    message = 'Não foi possível confirmar a revanche. Atualizando a sala…';
  } finally {
    busy = false;
    render();
    if (message) void refresh();
  }
}
async function refresh(): Promise<void> {
  if (!ticket || busy || refreshing) return;
  refreshing = true;
  try {
    const updated =
      botTurn() && !connectionError
        ? await request('/commands', {
            commandId: crypto.randomUUID(),
            expectedRevision: match!.revision,
            type: 'BOT_TURN',
          })
        : await request('');
    if (busy) return;
    const recovered = !!connectionError;
    connectionError = '';
    if (match && updated.id === match.id && updated.revision <= match.revision) {
      if (updated.revision === match.revision && updated.options?.remainingMs != null)
        deadline = performance.now() + updated.options.remainingMs;
      if (recovered) render();
      return;
    }
    message = '';
    const previous = match;
    if (previous && updated.id === previous.id) {
      const oldCells = new Set(previous.state.incoming.map((shot) => `${shot.cell.row},${shot.cell.column}`));
      const latest = updated.state.incoming.filter(
        (shot) => !oldCells.has(`${shot.cell.row},${shot.cell.column}`),
      );
      if (latest.length) {
        if (latest.length === 1) newShot = latest[0];
        else lastImpact = undefined;
        showShotResult(latest, updated, true);
      }
    }
    if (
      previous?.state.phase === 'IN_PROGRESS' &&
      updated.state.phase === 'IN_PROGRESS' &&
      updated.state.outgoing.length === previous.state.outgoing.length &&
      updated.state.incoming.length === previous.state.incoming.length
    )
      message = 'Tempo esgotado. Turno atualizado.';
    receive(updated);
    render();
  } catch (e) {
    const error =
      e instanceof TypeError
        ? 'Sem conexão. Tentando reconectar…'
        : e instanceof Error
          ? e.message
          : 'Erro de conexão.';
    if (!busy && connectionError !== error) {
      connectionError = error;
      render();
    }
  } finally {
    refreshing = false;
    schedulePractice();
  }
}
async function command(type: 'PLACE_FLEET' | 'FIRE', value: Ship[] | Cell): Promise<void> {
  if (!match || busy) return;
  let committed = false;
  busy = true;
  message = '';
  render();
  try {
    const commandId = crypto.randomUUID();
    const payload = () => ({
      commandId,
      expectedRevision: match!.revision,
      type,
      fleet: type === 'PLACE_FLEET' ? value : null,
      livery: type === 'PLACE_FLEET' && !practice ? colors : null,
      target: type === 'FIRE' ? value : null,
    });
    try {
      receive(await request<Match>('/commands', payload()));
    } catch (e) {
      if (!(e instanceof RevisionConflict)) throw e;
      const round = match.options?.roundId;
      receive(await request<Match>(''));
      if (round !== match.options?.roundId || (type === 'FIRE' && match.options?.turnSeconds)) throw e;
      const valid =
        type === 'PLACE_FLEET'
          ? match.state.phase === 'SETUP' && !match.state.fleet.length
          : match.state.phase === 'IN_PROGRESS' &&
            match.state.yourTurn &&
            ![
              ...match.state.outgoing,
              ...((match.rules.rulesVersion ?? 0) >= 2 ? match.state.incoming : []),
            ].some((s) => s.cell.row === (value as Cell).row && s.cell.column === (value as Cell).column);
      if (!valid) throw e;
      receive(await request<Match>('/commands', payload()));
    }
    committed = true;
    if (type === 'FIRE') {
      const cell = value as Cell;
      const outcome = match.state.outgoing.find(
        (s) => s.cell.row === cell.row && s.cell.column === cell.column,
      );
      newShot = outcome;
      if (outcome) showShotResult([outcome], match, false);
    }
  } catch (e) {
    if (practice && !ticket) connectionError = 'Treino expirado. Volte ao catálogo e inicie outro.';
    message =
      e instanceof TypeError
        ? 'Falha de conexão. Confira o mapa antes de tentar novamente.'
        : e instanceof Error
          ? e.message
          : 'Erro ao enviar jogada.';
  } finally {
    busy = false;
    render();
    if (!committed) void refresh();
    else schedulePractice();
  }
}
function board(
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
  const wrapper = document.createElement('section');
  wrapper.className = 'panel';
  const grid = document.createElement('div');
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
  if (newShot) lastImpact = coordinate(newShot.cell);
  const buttons: HTMLButtonElement[] = [];
  const resultName = (shot: Shot) =>
    shot.result === 'MISS' ? 'água' : shot.result === 'SUNK' ? 'navio afundado' : 'acerto';
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++) {
      if (column === 0) {
        const label = document.createElement('span');
        label.className = 'axis';
        label.style.gridColumn = '1';
        label.style.gridRow = String(row + 2);
        label.appendChild(document.createElement('b')).textContent = String(row + 1);
        grid.append(label);
      }
      const key = `${row},${column}`,
        ownShot = outgoing.find((s) => s.cell.row === row && s.cell.column === column),
        enemyShot = incoming.find((s) => s.cell.row === row && s.cell.column === column),
        selected = occupied.has(key);
      const button = document.createElement('button');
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
      buttons.push(button);
      if (!button.disabled) {
        for (const event of ['pointerenter', 'focus'])
          button.addEventListener(event, () => aim({ row, column }));
        for (const event of ['pointerleave', 'blur']) button.addEventListener(event, () => aim());
      }
      button.addEventListener('click', () => click(row, column));
      grid.append(button);
      if (shots.length) {
        const mark = document.createElement('span');
        mark.className = `shot-mark ${shots.some((shot) => shot.result !== 'MISS') ? 'hit' : 'miss'}`;
        mark.style.gridColumn = String(column + 2);
        mark.style.gridRow = String(row + 2);
        mark.setAttribute('aria-hidden', 'true');
        const latest = coordinate({ row, column }) === lastImpact;
        if (latest) mark.classList.add('latest');
        mark.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true">
          <path class="outline" d="M6 6L34 34M34 6L6 34"/>
          <path class="ink" d="M6 6L34 34M34 6L6 34"/>
          ${latest ? '<path class="corners" d="M2 11V2H11M29 2H38V11M38 29V38H29M11 38H2V29"/>' : ''}
        </svg>`;
        if (latest) button.setAttribute('aria-label', button.getAttribute('aria-label') + ', último disparo');
        button.title = button.getAttribute('aria-label')!;
        button.addEventListener('pointerenter', () => {
          aim({ row, column });
          root.querySelector<HTMLElement>('.warning')!.textContent = resultName(shots[0]);
        });
        button.addEventListener('pointerleave', () => aim());
        grid.append(mark);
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
  newShot = undefined;
  launchFrom = undefined;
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
function render(): void {
  window.clearTimeout(clockTimer);
  root.innerHTML = `<section class="shell">
    <header><h1>Batalha Naval</h1><span class="mode"></span>
      <select aria-label="Cenário do mar" class="scene">
        <option value="day">Dia</option><option value="cycle">Ciclo dia e noite</option><option value="night">Noite</option>
        <option value="storm">Tempestade</option><option value="fog">Neblina</option>
      </select>
      <button type="button" class="exit">← ${practice ? 'Sair do treino' : 'Voltar à sala'}</button></header>
    <p class="feedback" role="alert"></p>
    <div class="layout"></div></section>`;
  const picker = root.querySelector<HTMLSelectElement>('.scene')!;
  picker.after(soundControl());
  picker.disabled = !practice;
  picker.value = practice ? scene : (match?.options?.scene ?? 'day');
  if (!picker.value) picker.value = 'day';
  document.body.dataset.scene = picker.value;
  updateLighting();
  picker.onchange = () => {
    document.body.dataset.scene = scene = picker.value;
    updateLighting();
    weatherSound();
    try {
      localStorage.setItem('naval-scene', scene);
    } catch {
      /* Session-only preference. */
    }
  };
  root.querySelector('.exit')!.addEventListener('click', () => {
    if (window.parent !== window)
      sendBridgeMessage(window.parent, location.origin, {
        protocolVersion: 1,
        type: 'GAME_EXIT_REQUESTED',
        requestId: crypto.randomUUID(),
        payload: {},
      });
  });
  root.querySelector<HTMLElement>('.feedback')!.textContent = connectionError || message;
  if (!match) return;

  const current = match,
    { state, rules } = current;
  const { boardSize: size, fleet } = rules;
  const setup = state.phase === 'SETUP',
    finished = state.phase === 'FINISHED';
  const placing = setup && !state.fleet.length;
  const own = placing ? ships : state.fleet;
  const next = own.length;
  const occupied = new Set(own.flatMap(shipCells).map((c) => `${c.row},${c.column}`));
  const isShared = shared(current);
  const active = placing ? next < fleet.length : !setup && !finished && state.yourTurn;
  const shipName = (i: number) => (fleet.join() === '5,4,3,3,2' ? names[i] : `Navio ${i + 1}`);
  root.querySelector('.mode')!.textContent = practice ? 'Treino' : `${size} × ${size}`;
  const layout = root.querySelector<HTMLElement>('.layout')!;
  layout.innerHTML = `<div class="status" role="status"><strong></strong><span></span></div>
    <aside class="roster panel"><h2>Sua frota <span></span></h2><ol></ol></aside>
    <aside class="console panel"><div class="scope" aria-hidden="true"><b class="coordinate">––</b></div>
      <div class="warning"></div><div class="details"></div></aside>`;
  const status = layout.querySelector<HTMLElement>('.status')!;
  const setStatus = (title: string, tip: string, tone = 'ready') => {
    status.classList.add(tone);
    status.querySelector('strong')!.textContent = title;
    status.querySelector('span')!.textContent = tip;
  };
  if (connectionError) setStatus('Partida interrompida', 'Disparos bloqueados até a atualização.', 'waiting');
  else if (busy)
    setStatus('Enviando…', setup ? 'Confirmando sua frota' : 'Aguardando o resultado do disparo', 'waiting');
  else if (finished)
    setStatus(
      state.draw ? 'Empate' : state.winner ? 'Vitória!' : 'Derrota',
      state.draw
        ? 'As duas frotas afundaram.'
        : state.winner
          ? 'Você afundou a frota adversária.'
          : 'Sua frota foi destruída.',
      'end',
    );
  else if (placing && active)
    setStatus(
      'Posicione sua frota',
      `${shipName(next)} · ${fleet[next]} casas ${horizontal ? 'à direita →' : 'para baixo ↓'}`,
    );
  else if (placing) setStatus('Frota posicionada', 'Confirme sua formação para começar.');
  else if (setup) setStatus('Frota confirmada', 'Aguardando a formação adversária.', 'waiting');
  else if (state.yourTurn)
    setStatus(
      'Sua vez',
      rules.rulesVersion === 3
        ? 'Escolha o alvo. Se acertar, atire de novo!'
        : 'Escolha uma casa para disparar.',
    );
  else if (practice) setStatus('Vez do computador', 'Preparando o próximo disparo…', 'waiting');
  else setStatus('Vez do adversário', 'Aguarde para disparar.', 'waiting');

  if (botTurn() && !connectionError) status.classList.add('thinking');
  motionPhase(layout.querySelector<HTMLElement>('.scope')!, 5000, 0);
  const map = board(
    size,
    own,
    state.sunkOpponentShips ?? [],
    occupied,
    state.incoming,
    state.outgoing,
    isShared,
    (active || placing) && !connectionError,
    (row, column) => {
      if (!setup) {
        void command('FIRE', { row, column });
        return;
      }
      if (next >= fleet.length) return;
      const ship = { start: { row, column }, horizontal, length: fleet[next] };
      if (!canPlace(ship, ships, size)) message = 'Escolha um espaço livre dentro do mapa ou gire o navio.';
      else {
        launchFrom = next;
        ships.push(ship);
        message = '';
      }
      render();
    },
  );
  if (!practice && !finished) {
    const label = document.createElement('small');
    label.className = 'sync';
    status.append(label);
    showConnection(live);
  }
  if (!setup && !finished && current.options?.remainingMs != null) countdown(status);
  if (finished && !practice && current.options) {
    const pending = current.options.rematch;
    function action(label: string, cancel: boolean) {
      const button = document.createElement('button');
      button.textContent = label;
      button.disabled = busy;
      button.onclick = () => void vote(cancel);
      status.append(button);
    }
    if (pending === 'SENT') status.querySelector('span')!.textContent = 'Aguardando o adversário aceitar…';
    if (pending === 'RECEIVED') status.querySelector('span')!.textContent = 'O adversário pediu revanche.';
    if (pending !== 'SENT') action(pending === 'NONE' ? 'Pedir revanche' : 'Aceitar revanche', false);
    if (pending !== 'NONE') action(pending === 'SENT' ? 'Cancelar pedido' : 'Recusar', true);
  }
  map.classList.add('map');
  layout.append(map);

  const list = layout.querySelector('ol')!;
  let afloat = 0;
  fleet.forEach((length, i) => {
    const hits = own[i] ? damage(own[i], state.incoming, state.outgoing, isShared) : [];
    const remaining = length - hits.filter(Boolean).length;
    if (own[i] && remaining) afloat++;
    const item = document.createElement('li');
    item.className = !remaining ? 'lost' : own[i] ? 'placed' : i === next ? 'current' : 'pending';
    const summary = setup
      ? own[i]
        ? '✓'
        : String(length)
      : remaining
        ? `${remaining}/${length}`
        : 'Afundado';
    item.innerHTML = `<img src="${models[i % models.length]}" alt=""><div>${shipName(i)} <small>${summary}</small></div><div class="segments" aria-hidden="true"></div>`;
    for (let j = 0; j < length; j++) {
      const segment = document.createElement('i');
      if (hits[j]) segment.className = 'damaged';
      item.lastElementChild!.append(segment);
    }
    list.append(item);
  });
  layout.querySelector('h2 span')!.textContent = `${afloat}/${fleet.length}`;
  const details = layout.querySelector<HTMLElement>('.details')!;
  if (placing) {
    if (!busy)
      layout.querySelector('.roster')!.append(
        customize(colors, (value) => {
          colors = value;
          render();
        }),
      );
    const add = (text: string, disabled: boolean, fn: () => void, primary = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = primary ? 'primary' : 'secondary';
      b.textContent = text;
      b.disabled = disabled || busy;
      b.addEventListener('click', () => {
        message = '';
        fn();
      });
      details.append(b);
    };
    if (practice)
      add('⚄ Sortear frota', false, () => {
        launchFrom = 0;
        ships = randomFormation(size, fleet);
        render();
      });
    add('↻ Girar navio', !active, () => {
      horizontal = !horizontal;
      render();
    });
    add('↶ Desfazer', !next, () => {
      ships.pop();
      render();
    });
    add(
      'Confirmar frota',
      active || !!connectionError,
      () => {
        void command('PLACE_FLEET', ships);
      },
      true,
    );
    const tip = document.createElement('p');
    tip.textContent = practice
      ? 'Treino solo. Posicione os navios ou sorteie uma formação e confirme.'
      : state.opponentReady
        ? 'O adversário já está pronto.'
        : 'Sua formação é secreta.';
    tip.textContent += ' Arraste para mover um navio antes de confirmar.';
    details.append(tip);
    if (!busy && !connectionError)
      enableDrag(
        layout,
        size,
        ships,
        active ? { start: { row: 0, column: 0 }, horizontal, length: fleet[next] } : undefined,
        (index, candidate) => {
          if (candidate) {
            ships[index] = candidate;
            message = '';
          } else message = 'Posição inválida. A formação foi mantida.';
          render();
        },
      );
  } else if (setup) {
    details.innerHTML = '<p>Frota em posição. A partida começa quando o adversário confirmar os navios.</p>';
  } else {
    details.innerHTML = `<h2>Combate</h2>
      <div>Seus disparos <b>${state.outgoing.length}</b></div>
      <div>Tiros recebidos <b>${state.incoming.length}</b></div>
      <div>Inimigos afundados <b>${state.sunkOpponentShips?.length ?? 0}/${fleet.length}</b></div>`;
    if (isShared && !finished)
      details.insertAdjacentHTML(
        'beforeend',
        '<p>Evite atingir seus navios. Os disparos afetam as duas frotas.</p>',
      );
  }
}
render();
fetch('./game.json')
  .then((r) => r.json())
  .then((manifest) => {
    if (!isGameManifest(manifest)) throw new Error('Manifesto inválido');
  })
  .catch(() => {
    message = 'Não foi possível validar o jogo.';
    render();
  });
if (window.parent !== window) {
  const requestId = crypto.randomUUID();
  window.addEventListener('message', (event) => {
    const value = readBridgeMessage(event, location.origin, window.parent);
    if (!value || value.type !== 'PLATFORM_INIT' || value.requestId !== requestId || initialized) return;
    initialized = true;
    matchId = value.payload.matchId;
    ticket = value.payload.ticket;
    practice = value.payload.playerId === 'practice';
    sendBridgeMessage(window.parent, location.origin, {
      protocolVersion: 1,
      type: 'GAME_INITIALIZED',
      requestId,
      payload: {},
    });
    message = 'Conectando à partida...';
    render();
    if (practice) void refresh();
    else
      stopLive = followMatch(
        () => request<SocketGrant>('/socket-ticket', {}),
        () => match?.revision ?? -1,
        () => busy || refreshing,
        refresh,
        showConnection,
      );
  });
  sendBridgeMessage(window.parent, location.origin, {
    protocolVersion: 1,
    type: 'GAME_READY',
    requestId,
    payload: {},
  });
  window.addEventListener('pagehide', () => stopLive?.());
} else {
  message = 'Abra este jogo pelo Play Hub para entrar em uma partida.';
  render();
}
