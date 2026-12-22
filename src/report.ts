import type { Match } from './match';
import { shipCells, type Ship } from './placement';
import { coordinate } from './tactical';
import './report.css';

type Report = NonNullable<Match['report']>;
const positions = (ships: Ship[]) => new Set(ships.flatMap(shipCells).map(coordinate));
export function statistics(own: Ship[], report: Report) {
  const home = positions(own),
    enemy = positions(report.opponent);
  const fired = report.shots.filter((s) => s.mine);
  let best = 0,
    run = 0,
    hits = 0,
    friendly = 0;
  for (const { cell } of fired) {
    const key = coordinate(cell);
    if (home.has(key)) friendly++;
    if (enemy.has(key)) {
      hits++;
      best = Math.max(best, ++run);
    } else run = 0;
  }
  const marked = new Set(report.shots.map((s) => coordinate(s.cell)));
  const sunk = (fleet: Ship[]) =>
    fleet.filter((ship) => shipCells(ship).every((c) => marked.has(coordinate(c)))).length;
  return {
    accuracy: fired.length ? Math.round((hits * 100) / fired.length) : 0,
    best,
    friendly,
    shots: fired.length,
    lost: sunk(own),
    destroyed: sunk(report.opponent),
  };
}

export function addReport(
  panel: HTMLElement,
  match: Match,
  actions?: { again: () => void; exit: () => void },
) {
  const report = match.report!;
  const button = document.createElement('button');
  button.className = 'review-open';
  button.textContent = 'Relatório e replay';
  panel.append(button);

  button.onclick = () => {
    button.dataset.opened = 'true';
    const { shots, opponent, seconds } = report;
    const { fleet } = match.state;
    const stats = statistics(fleet, report);
    const size = match.rules.boardSize;
    const dialog = document.createElement('dialog');
    dialog.className = 'review';
    dialog.setAttribute('aria-label', 'Relatório de batalha');
    const result = match.state.draw ? 'Empate' : match.state.winner ? 'Vitória' : 'Derrota';
    dialog.innerHTML = `
      <header class="review-head">
        <span class="review-kicker">RELATÓRIO DE BATALHA</span>
        <form method="dialog"><button class="review-close" aria-label="Fechar relatório">×</button></form>
        <h2>${result}</h2>
        <span class="review-subtitle">${size} × ${size} · ${seconds == null ? 'Duração indisponível' : Math.floor(seconds / 60) + ' min ' + (seconds % 60) + ' s'}</span>
      </header>
      <section class="review-stats" aria-label="Estatísticas da partida">
        <article><b>${stats.accuracy}%</b><span>Precisão</span></article>
        <article><b>${stats.shots}</b><span>Disparos</span></article>
        <article><b>${stats.best}</b><span>Maior sequência</span></article>
      </section>
      <div class="review-section-title">REPLAY TÁTICO</div>
      <div class="review-map"></div>
      <div class="review-legend"><span><i class="legend-home"></i>Sua frota</span><span><i class="legend-away"></i>Frota inimiga</span><span><i class="legend-shot">×</i>Disparo</span></div>
      <output class="review-progress" aria-live="polite"></output>
      <div class="review-controls"><button class="review-play">▶ Reproduzir</button><input aria-label="Disparo" type="range" min="0" max="${shots.length}" value="${shots.length}"></div>
      <p class="review-summary">${stats.destroyed}/${opponent.length} navios inimigos afundados <span>·</span> ${fleet.length - stats.lost}/${fleet.length} navios aliados restantes <span>·</span> ${stats.friendly} disparos na própria frota</p>`;
    const grid = dialog.querySelector<HTMLElement>('.review-map')!;
    grid.style.setProperty('--report-size', String(size));
    const home = positions(fleet),
      away = positions(opponent);
    const tiles = new Map<string, HTMLElement>();
    for (let i = 0; i < size * size; i++) {
      const key = coordinate({ row: Math.floor(i / size), column: i % size });
      const tile = document.createElement('span');
      tile.title = key;
      tile.classList.toggle('home', home.has(key));
      tile.classList.toggle('away', away.has(key));
      grid.append(tile);
      tiles.set(key, tile);
    }
    const slider = dialog.querySelector('input')!,
      play = dialog.querySelector<HTMLButtonElement>('.review-play')!;
    let timer: number | undefined;
    function pause() {
      window.clearInterval(timer);
      timer = undefined;
      play.textContent = '▶ Reproduzir';
    }
    function draw() {
      const n = slider.valueAsNumber;
      for (const tile of tiles.values()) {
        tile.textContent = '';
        tile.classList.remove('last');
      }
      for (const shot of shots.slice(0, n))
        tiles.get(coordinate(shot.cell))!.textContent = shot.result === 'MISS' ? '·' : '×';
      const last = shots[n - 1];
      if (last) tiles.get(coordinate(last.cell))!.classList.add('last');
      dialog.querySelector('output')!.value =
        n +
        '/' +
        shots.length +
        (last
          ? ' · ' +
            (last.mine ? 'Você' : 'Rival') +
            ' · ' +
            coordinate(last.cell) +
            ' · ' +
            { MISS: 'Água', HIT: 'Acerto', SUNK: 'Afundou' }[last.result]
          : ' · Início');
      if (n === shots.length) pause();
    }
    slider.oninput = () => {
      pause();
      draw();
    };
    play.onclick = () => {
      if (timer !== undefined) {
        pause();
        return;
      }
      if (slider.valueAsNumber === shots.length) slider.value = '0';
      draw();
      play.textContent = 'Ⅱ Pausar';
      timer = window.setInterval(() => {
        slider.stepUp();
        draw();
      }, 650);
    };
    dialog.onclose = () => {
      pause();
      dialog.remove();
    };
    if (actions) {
      const footer = document.createElement('footer');
      for (const [label, action] of [
        ['← Catálogo', actions.exit],
        ['Revanche', actions.again],
      ] as const) {
        const item = document.createElement('button');
        item.textContent = label;
        item.onclick = () => {
          pause();
          dialog.close();
          action();
        };
        footer.append(item);
      }
      dialog.append(footer);
    }
    document.body.append(dialog);
    draw();
    dialog.showModal();
  };
  return button;
}
