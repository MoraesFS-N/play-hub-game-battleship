import { addReport } from './report';
import { board, models } from './board';
import type { Match } from './match';
import { gameClient, RevisionConflict } from './client';
import { customize, standard } from './livery';
import { lighting, resetEffects } from './atmosphere';
import { soundControl, weatherSound } from './sound';
import { isGameManifest, readBridgeMessage, sendBridgeMessage } from '@play-hub/game-sdk';
import { randomFormation, canPlace, shipCells, type Ship, type Cell } from './placement';
import './style.css';
import { enableDrag } from './drag';
import { followMatch, type SocketGrant } from './live';
import { motionPhase } from './effects';

import { coordinate, damage, report, type Shot } from './tactical';

let stopLive: (() => void) | undefined;
let live = false;
function showConnection(connected: boolean) {
  live = connected;
  const label = root.querySelector('.sync');
  if (label) label.textContent = live ? '● Ao vivo' : '↻ Sincronizando';
}

const names = ['Porta-aviões', 'Encouraçado', 'Submarino', 'Cruzador', 'Destroier'];
const shared = (game: Match) => (game.rules.rulesVersion ?? 0) >= 2;
let connectionError = '';
const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('Elemento principal ausente');
const root: HTMLElement = app;
let match: Match | null = null;
let request: ReturnType<typeof gameClient>;
let stopped = false;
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
  if (!practice || stopped) return;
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

let scene = 'day';
try {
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

let colors = standard;
let deadline = 0;
let clockTimer: number | undefined;
function connectMatch(id: string, ticket: string) {
  return gameClient('/api/battleship/' + (practice ? 'practice/' : 'game/') + id, ticket, (reason) => {
    stopped = true;
    stopLive?.();
    window.clearTimeout(practiceTimer);
    connectionError = reason;
    render();
  });
}

let announced: string | undefined;
async function restartPractice() {
  if (!practice || busy || stopped || match?.state.phase !== 'FINISHED') return;
  busy = true;
  message = 'Preparando a próxima partida…';
  render();
  try {
    const start = gameClient('/api/battleship/practice', '', () => {});
    const grant = await start<{ id: string; ticket: string; playerId: string }>(
      '?boardSize=' + match.rules.boardSize,
      {},
    );
    if (!grant.id || !grant.ticket || grant.playerId !== 'practice') throw Error();
    request = connectMatch(grant.id, grant.ticket);
    match = null;
    horizontal = true;
    message = 'Carregando o mapa…';
    connectionError = '';
    root.querySelector('.layout')?.replaceChildren();
  } catch {
    message = 'Não foi possível iniciar a revanche. Tente novamente ou saia do treino.';
  } finally {
    busy = false;
    render();
    if (!match) void refresh();
  }
}

function receive(next: Match) {
  if (!match || next.id !== match.id || next.options?.roundId !== match.options?.roundId) {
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
  if (!match || busy || stopped) return;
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
  if (stopped || busy || refreshing) return;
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
    if (busy || stopped) return;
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
  if (!match || busy || stopped) return;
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
    if (practice && stopped) connectionError = 'Treino expirado. Volte ao catálogo e inicie outro.';
    message =
      e instanceof TypeError
        ? 'Falha de conexão. Confira o mapa antes de tentar novamente.'
        : e instanceof Error
          ? e.message
          : 'Erro ao enviar jogada.';
  } finally {
    busy = false;
    render();
    if (!committed && !stopped) void refresh();
    else schedulePractice();
  }
}
function render(): void {
  window.clearTimeout(clockTimer);
  if (!root.querySelector('.shell'))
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
  if (!root.querySelector('.sound')) picker.after(soundControl());
  root.querySelector('.exit')!.textContent = practice ? '← Sair do treino' : '← Voltar à sala';
  picker.disabled = !practice && !!match && match.state.phase !== 'SETUP';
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
  root.querySelector<HTMLButtonElement>('.exit')!.onclick = () => {
    if (window.parent !== window)
      sendBridgeMessage(window.parent, location.origin, {
        protocolVersion: 1,
        type: 'GAME_EXIT_REQUESTED',
        requestId: crypto.randomUUID(),
        payload: {},
      });
  };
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
  if (!layout.querySelector('.status'))
    layout.innerHTML = `<div class="status" role="status"><strong></strong><span></span></div>
    <aside class="roster panel"><h2>Sua frota <span></span></h2><ol></ol></aside>
    <aside class="console panel"><div class="scope" aria-hidden="true"><b class="coordinate">––</b></div>
      <div class="warning"></div><div class="details"></div></aside>`;
  const status = layout.querySelector<HTMLElement>('.status')!;
  status.className = 'status';
  status.innerHTML = '<strong></strong><span></span>';
  layout.querySelector('ol')!.replaceChildren();
  layout.querySelector('.livery')?.remove();
  layout.querySelector('.details')!.replaceChildren();
  layout.querySelector('.warning')!.textContent = '';
  layout.querySelector('.coordinate')!.textContent = '––';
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
  if (newShot) lastImpact = coordinate(newShot.cell);
  const map = board(
    { root, match: current, colors, horizontal, busy, newShot, lastImpact, launchFrom },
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
  if (!stopped && !setup && !finished && current.options?.remainingMs != null) countdown(status);
  if (!stopped && finished && !practice && current.options) {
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
  newShot = undefined;
  launchFrom = undefined;
  map.classList.add('map');
  if (!map.isConnected) layout.append(map);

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
    if (finished && practice && !stopped) {
      const again = document.createElement('button');
      again.className = 'primary';
      again.textContent = 'Revanche';
      again.disabled = busy;
      again.onclick = () => void restartPractice();
      details.append(again);
    }
    if (finished && current.report) {
      const open = addReport(
        details,
        current,
        practice && !stopped && !busy
          ? {
              again: () => void restartPractice(),
              exit: () => root.querySelector<HTMLButtonElement>('.exit')!.click(),
            }
          : undefined,
      );
      if (practice && announced !== current.id) {
        announced = current.id;
        window.setTimeout(() => {
          if (
            match?.id === current.id &&
            !busy &&
            !stopped &&
            !document.querySelector('.review') &&
            !open.dataset.opened &&
            open.isConnected
          )
            open.click();
        }, 1400);
      }
    }
    if (isShared && !finished)
      details.insertAdjacentHTML(
        'beforeend',
        '<p>Evite atingir seus navios. Os disparos afetam as duas frotas.</p>',
      );
  }
}
render();
async function bootstrap() {
  const valid = await fetch('./game.json')
    .then((r) => r.json())
    .then((manifest) => {
      if (!isGameManifest(manifest) || manifest.id !== 'battleship') throw new Error('Manifesto inválido');
      return true;
    })
    .catch(() => {
      message = 'Não foi possível validar o jogo.';
      render();
    });
  if (!valid) return;
  if (window.parent !== window) {
    const requestId = crypto.randomUUID();
    window.addEventListener('message', (event) => {
      const value = readBridgeMessage(event, location.origin, window.parent);
      if (!value || value.type !== 'PLATFORM_INIT' || value.requestId !== requestId || initialized) return;
      initialized = true;
      practice = value.payload.playerId === 'practice';
      request = connectMatch(value.payload.matchId, value.payload.ticket);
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
}
void bootstrap();
