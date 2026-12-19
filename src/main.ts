import { isGameManifest, readBridgeMessage, sendBridgeMessage } from '@play-hub/game-sdk';
import { canPlace, shipCells, type Ship, type Cell } from './placement';
import carrier from './assets/ships/03-porta-avioes.svg';
import frigate from './assets/ships/01-fragata.svg';
import submarine from './assets/ships/05-submarino.svg';
import destroyer from './assets/ships/02-destroyer.svg';
import hovercraft from './assets/ships/04-hovercraft.svg';
import './style.css';

type Shot = { cell: Cell; result: 'MISS' | 'HIT' | 'SUNK' };
type RevealedShip = { ship: Ship; modelIndex: number };
type Match = { id: string; revision: number; rules: { boardSize: number; fleet: number[]; rulesVersion?: number }; state: { phase: 'SETUP' | 'IN_PROGRESS' | 'FINISHED'; yourTurn: boolean; winner: boolean; fleet: Ship[]; outgoing: Shot[]; incoming: Shot[]; opponentReady: boolean; sunkOpponentShips?: RevealedShip[]; draw?: boolean } };
class RevisionConflict extends Error {}
const names: Record<number, string> = { 5: 'Porta-aviões', 4: 'Encouraçado', 3: 'Navio', 2: 'Destroier' };
const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('Elemento principal ausente');
const root: HTMLElement = app;
let match: Match | null = null;
let matchId = '', ticket = '';
let ships: Ship[] = [];
let horizontal = true, busy = false;
let message = 'Aguardando o portal iniciar a partida...';
let initialized = false;
let popupTimer: number | undefined;
let popupElement: HTMLElement | null = null;
let refreshing = false;
function showShotResult(result: Shot['result']): void {
  if (popupTimer !== undefined) window.clearTimeout(popupTimer);
  popupElement?.remove();
  const notice = document.createElement('div');
  notice.className = `shot-popup ${result.toLowerCase()}`;
  notice.setAttribute('role', 'status');
  notice.textContent = result === 'SUNK' ? '💥 Navio afundado!' : result === 'HIT' ? '🎯 Acertou um navio!' : '🌊 Água!';
  document.body.append(notice);
  popupElement = notice;
  popupTimer = window.setTimeout(() => { notice.remove(); if (popupElement === notice) popupElement = null; popupTimer = undefined; }, 2000);
}
let exploding: { key: string; timer: number } | null = null;
function animateShot(cell: Cell): void {
  if (exploding) window.clearTimeout(exploding.timer);
  const key = `${cell.row},${cell.column}`;
  exploding = { key, timer: window.setTimeout(() => { exploding = null; render(); }, 900) };
}

async function request(path: string, body?: unknown): Promise<Match> {
  const headers: Record<string, string> = { 'X-Game-Ticket': ticket };
  if (body) {
    const csrf = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
    if (!csrf.ok) throw new Error('Sua sessão expirou.');
    const token = await csrf.json() as { headerName: string; token: string };
    headers[token.headerName] = token.token;
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch('/api/battleship/game/' + matchId + path, { credentials: 'same-origin', headers, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
  if (response.status === 409) throw new RevisionConflict('A partida mudou. Atualizando o tabuleiro.');
  if (response.status === 401 || response.status === 403) throw new Error('Sua sessão ou ingresso expirou. Volte à sala e entre novamente.');
  if (!response.ok) throw new Error('Não foi possível concluir a jogada. Tente novamente.');
  return await response.json() as Match;
}
async function refresh(): Promise<void> {
  if (!ticket || busy || refreshing) return;
  refreshing = true;
  try {
    const updated = await request('');
    if (busy || (match && updated.id === match.id && updated.revision <= match.revision)) return;
    const previous = match;
    if (previous && updated.id === previous.id) {
      const oldCells = new Set(previous.state.incoming.map(shot => `${shot.cell.row},${shot.cell.column}`));
      const latest = updated.state.incoming.filter(shot => !oldCells.has(`${shot.cell.row},${shot.cell.column}`));
      if (latest.length) {
        animateShot(latest[latest.length - 1].cell);
        showShotResult(latest[latest.length - 1].result);
      }
    }
    match = updated; render();
  } catch (e) { message = e instanceof Error ? e.message : 'Erro de conexão.'; render(); }
  finally { refreshing = false; }
}
async function command(type: 'PLACE_FLEET' | 'FIRE', value: Ship[] | Cell): Promise<void> {
  if (!match || busy) return;
  busy = true; render();
  try {
    const commandId = crypto.randomUUID();
    const payload = () => ({ commandId, expectedRevision: match!.revision, type, fleet: type === 'PLACE_FLEET' ? value : null, target: type === 'FIRE' ? value : null });
    try { match = await request('/commands', payload()); }
    catch (e) {
      if (!(e instanceof RevisionConflict)) throw e;
      match = await request('');
      const valid = type === 'PLACE_FLEET' ? match.state.phase === 'SETUP' && !match.state.fleet.length : match.state.phase === 'IN_PROGRESS' && match.state.yourTurn && ![...match.state.outgoing, ...((match.rules.rulesVersion ?? 0) >= 2 ? match.state.incoming : [])].some(s => s.cell.row === (value as Cell).row && s.cell.column === (value as Cell).column);
      if (!valid) throw e;
      match = await request('/commands', payload());
    }
    if (type === 'PLACE_FLEET') message = 'Frota confirmada! Aguardando seu adversário.';
    else {
      const cell = value as Cell;
      const outcome = match.state.outgoing.find(s => s.cell.row === cell.row && s.cell.column === cell.column)?.result;
      animateShot(cell);
      if (outcome) { message = ''; showShotResult(outcome); }
    }
  } catch (e) { message = e instanceof Error ? e.message : 'Erro ao enviar jogada.'; }
  finally { busy = false; render(); void refresh(); }
}
function board(size: number, ships: Ship[], sunkOpponentShips: RevealedShip[], occupied: Set<string>, incoming: Shot[], outgoing: Shot[], sharedShots: boolean, clickable: boolean, click: (row: number, column: number) => void): HTMLElement {
  const wrapper = document.createElement('section'); wrapper.className = 'panel';
  const grid = document.createElement('div'); grid.className = 'board'; grid.style.setProperty('--ocean-delay', `${-(performance.now() % 32000)}ms`); grid.style.gridTemplateColumns = `1.5rem repeat(${size},1fr)`; grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Oceano compartilhado');
  const corner = document.createElement('span'); corner.style.gridColumn = '1'; corner.style.gridRow = '1'; grid.append(corner);
  for (let column = 0; column < size; column++) { const label = document.createElement('span'); label.className = 'axis'; label.style.gridColumn = String(column + 2); label.style.gridRow = '1'; label.textContent = String.fromCharCode(65 + column); grid.append(label); }
  const resultName = (shot: Shot) => shot.result === 'MISS' ? 'água' : shot.result === 'SUNK' ? 'navio afundado' : 'acerto';
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    if (column === 0) { const label = document.createElement('span'); label.className = 'axis'; label.style.gridColumn = '1'; label.style.gridRow = String(row + 2); label.textContent = String(row + 1); grid.append(label); }
    const key = `${row},${column}`, ownShot = outgoing.find(s => s.cell.row === row && s.cell.column === column), enemyShot = incoming.find(s => s.cell.row === row && s.cell.column === column), selected = occupied.has(key);
    const button = document.createElement('button'); button.type = 'button';
    button.className = `cell${selected ? ' occupied' : ''}${exploding?.key === key ? ' explosion' : ''}`;
    button.style.gridColumn = String(column + 2); button.style.gridRow = String(row + 2);
    const shots = [ownShot, enemyShot].filter((shot): shot is Shot => !!shot);
    const descriptions = [selected ? 'seu navio' : '', ...new Set(shots.map(resultName))].filter(Boolean);
    button.setAttribute('aria-label', `${String.fromCharCode(65 + column)}${row + 1}, ${descriptions.join(', ') || 'não atingida'}`);
    button.disabled = !clickable || !!ownShot || (sharedShots && !!enemyShot) || busy;
    button.addEventListener('click', () => click(row, column)); grid.append(button);
    if (shots.length) {
      const mark = document.createElement('span');
      mark.className = `shot-mark ${shots.some(shot => shot.result !== 'MISS') ? 'hit' : 'miss'}`;
      mark.style.gridColumn = String(column + 2); mark.style.gridRow = String(row + 2);
      mark.setAttribute('aria-hidden', 'true'); grid.append(mark);
    }
  }
  const models = [carrier, frigate, submarine, destroyer, hovercraft];
  const displayed = [...ships.map((ship, modelIndex) => ({ ship, modelIndex, revealed: false })), ...sunkOpponentShips.map(({ ship, modelIndex }) => ({ ship, modelIndex, revealed: true }))];
  displayed.forEach(({ ship, modelIndex, revealed }) => {
    const overlay = document.createElement('span'); overlay.className = `ship-overlay${revealed ? ' revealed' : ''}`;
    overlay.style.gridColumn = `${ship.start.column + 2} / span ${ship.horizontal ? ship.length : 1}`;
    overlay.style.gridRow = `${ship.start.row + 2} / span ${ship.horizontal ? 1 : ship.length}`;
    const image = document.createElement('img'); image.src = models[modelIndex % models.length]; image.alt = ''; image.draggable = false;
    if (!ship.horizontal) { image.className = 'vertical'; image.style.setProperty('--ship-length', String(ship.length)); }
    overlay.setAttribute('aria-hidden', 'true'); overlay.append(image); grid.append(overlay);
  });
  wrapper.append(grid);
  const legend = document.createElement('p'); legend.className = 'hint legend'; legend.innerHTML = 'Seu navio aparece na grade <span class="legend-item"><span class="legend-x hit" aria-hidden="true">✕</span> Acerto</span><span class="legend-item"><span class="legend-x miss" aria-hidden="true">✕</span> Água</span>'; wrapper.append(legend);
  return wrapper;
}
function render(): void {
  root.innerHTML = '<section class="shell"><header><p class="eyebrow">PLAY HUB · BATALHA NAVAL</p><h1>⚓ Batalha Naval</h1><p class="status" role="status"></p></header><div class="layout"></div><p class="feedback" role="status"></p><button type="button" class="secondary exit">← Voltar à sala</button></section>';
  root.querySelector('.exit')!.addEventListener('click', () => { if (window.parent !== window) sendBridgeMessage(window.parent, location.origin, { protocolVersion: 1, type: 'GAME_EXIT_REQUESTED', requestId: crypto.randomUUID(), payload: {} }); });
  root.querySelector<HTMLElement>('.feedback')!.textContent = message;
  if (!match) return;
  const current = match, size = current.rules.boardSize, state = current.state, fleet = current.rules.fleet;
  const next = ships.length, own = state.fleet.length ? state.fleet : ships;
  const occupied = new Set(own.flatMap(shipCells).map(c => `${c.row},${c.column}`));
  root.querySelector<HTMLElement>('.status')!.textContent = state.phase === 'FINISHED' ? state.draw ? '🤝 A partida terminou empatada.' : state.winner ? '🏆 Você venceu!' : 'Fim de jogo. Seu adversário venceu.' : state.phase === 'SETUP' ? state.fleet.length ? 'Aguardando a frota adversária.' : 'Posicione sua frota em segredo.' : state.yourTurn ? 'Seu turno: escolha onde disparar.' : 'Aguarde o turno do adversário.';
  const layout = root.querySelector<HTMLElement>('.layout')!;
  layout.append(board(size, own, state.sunkOpponentShips ?? [], occupied, state.incoming, state.outgoing, (current.rules.rulesVersion ?? 0) >= 2, state.phase === 'SETUP' ? !state.fleet.length && next < fleet.length : state.phase === 'IN_PROGRESS' && state.yourTurn, (row, column) => {
    if (state.phase !== 'SETUP') { void command('FIRE', { row, column }); return; }
    const ship: Ship = { start: { row, column }, horizontal, length: fleet[ships.length] };
    if (!canPlace(ship, ships, size)) message = 'O navio precisa caber sem sobrepor outro.';
    else { ships = [...ships, ship]; message = ships.length === fleet.length ? 'Frota posicionada. Confirme para começar.' : 'Posicione o próximo navio.'; }
    render();
  }));
  if (state.phase === 'SETUP' && !state.fleet.length) {
    const side = document.createElement('aside'); side.className = 'panel';
    const title = document.createElement('h2'); title.textContent = 'Sua frota'; side.append(title);
    const list = document.createElement('ol'); list.className = 'fleet';
    fleet.forEach((length, i) => { const item = document.createElement('li'); item.textContent = `${i < next ? '✓' : '○'} ${names[length] ?? 'Navio'} · ${length} casas`; list.append(item); }); side.append(list);
    const add = (text: string, disabled: boolean, fn: () => void, primary = false) => { const b = document.createElement('button'); b.type = 'button'; b.className = primary ? 'primary' : 'secondary'; b.textContent = text; b.disabled = disabled || busy; b.addEventListener('click', fn); side.append(b); };
    add(`↻ Girar: ${horizontal ? 'horizontal' : 'vertical'}`, false, () => { horizontal = !horizontal; render(); });
    add('↶ Desfazer último', !ships.length, () => { ships = ships.slice(0, -1); render(); });
    add('Confirmar frota', ships.length !== fleet.length, () => { void command('PLACE_FLEET', ships); }, true); layout.append(side);
  }
}
render();
fetch('./game.json').then(r => r.json()).then(manifest => { if (!isGameManifest(manifest)) throw new Error('Manifesto inválido'); }).catch(() => { message = 'Não foi possível validar o jogo.'; render(); });
if (window.parent !== window) {
  const requestId = crypto.randomUUID();
  window.addEventListener('message', event => {
    const value = readBridgeMessage(event, location.origin, window.parent);
    if (!value || value.type !== 'PLATFORM_INIT' || value.requestId !== requestId || initialized) return;
    initialized = true; matchId = value.payload.matchId; ticket = value.payload.ticket;
    sendBridgeMessage(window.parent, location.origin, { protocolVersion: 1, type: 'GAME_INITIALIZED', requestId, payload: {} });
    message = 'Conectando à partida...'; render(); void refresh();
  });
  sendBridgeMessage(window.parent, location.origin, { protocolVersion: 1, type: 'GAME_READY', requestId, payload: {} });
  window.setInterval(() => { void refresh(); }, 2500);
} else { message = 'Abra este jogo pelo Play Hub para entrar em uma partida.'; render(); }
