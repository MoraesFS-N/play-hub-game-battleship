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
    dialog.innerHTML = `<form method="dialog"><strong>${match.state.draw ? 'Empate' : match.state.winner ? 'Vitória' : 'Derrota'} · ${size} × ${size}</strong><button>Fechar</button></form>
 <p>${seconds == null ? '' : Math.floor(seconds / 60) + ' min ' + (seconds % 60) + ' s · '}${stats.shots} disparos · ${stats.accuracy}% de precisão contra o rival</p>
 <p>Melhor sequência de acertos no rival: ${stats.best} · Fogo amigo: ${stats.friendly}</p>
 <p>Afundados: ${stats.destroyed}/${opponent.length} rivais · Sua frota restante: ${fleet.length - stats.lost}/${fleet.length}</p>
 <div class="review-map"></div><small>Sua frota em verde · Rival em laranja · Listras indicam sobreposição</small>
 <output></output><div class="review-controls"><button>Reproduzir</button><input aria-label="Disparo" type="range" min="0" max="${shots.length}" value="${shots.length}"></div>`;
    const grid = dialog.querySelector<HTMLElement>('.review-map')!;
    grid.style.gridTemplateColumns = 'repeat(' + size + ',1fr)';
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
      play = dialog.querySelector<HTMLButtonElement>('.review-controls button')!;
    let timer: number | undefined;
    function pause() {
      window.clearInterval(timer);
      timer = undefined;
      play.textContent = 'Reproduzir';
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
      play.textContent = 'Pausar';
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
        ['Voltar ao catálogo', actions.exit],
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
      dialog.querySelector('form')!.after(footer);
    }
    document.body.append(dialog);
    draw();
    dialog.showModal();
  };
  return button;
}
