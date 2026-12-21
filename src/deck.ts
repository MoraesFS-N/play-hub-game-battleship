import { paints, flags, standard } from './livery';
// Local coordinates run from stern to bow, with 100 units per cell.
// Invert the water plane's linear transform so masts rise vertically on screen.
export function elevation(horizontal: boolean, compact: boolean) {
  const [a, b, c, d] = compact ? [0.8, -0.18, 0.2, 0.68] : [0.66, -0.24, 0.34, 0.48];
  const det = a * d - b * c;
  const x = c / det,
    y = -a / det;
  return horizontal ? [x, y] : [y, -x];
}

type Point = [number, number];
const cache = new Map<string, string>();

export function deck(
  model: number,
  length: number,
  horizontal: boolean,
  compact: boolean,
  livery = standard,
) {
  const paint = livery.paint === 'steel' ? undefined : paints[livery.paint][1];
  const key = [livery.paint, livery.flag, model, length, horizontal, compact].join('/');
  const saved = cache.get(key);
  if (saved) return saved;
  const [dx, dy] = elevation(horizontal, compact);
  const L = length * 100;
  const carrier = model === 0,
    sub = model === 2;
  const beam = [33, 27, 19, 23, 21][model];
  const level = sub ? 2 : 9;
  // Widen the deck across the occupied lane without stretching the ship into adjacent cells.
  const widthScale = carrier ? 1.1 : 1.18;
  const center = horizontal ? 57 : 54;
  const offset = sub ? 0 : horizontal ? -4 : 4;
  const project = ([x, y]: Point, z: number) =>
    [x + offset + dx * z, center + y * widthScale + dy * z].map(Math.round).join(',');
  const polygon = (points: Point[], z: number, fill: string, stroke = 'none') =>
    `<polygon points="${points.map((p) => project(p, z)).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`;
  const line = (p: Point, q: Point, z: number, color: string, width = 2) =>
    `<path d="M${project(p, z)} L${project(q, z)}" stroke="${color}" stroke-width="${width}"/>`;
  const rect = (x: number, y: number, w: number, h: number): Point[] => [
    [x - w / 2, y - h / 2],
    [x + w / 2, y - h / 2],
    [x + w / 2, y + h / 2],
    [x - w / 2, y + h / 2],
  ];
  let art = '';
  // Clockwise footprints. Only faces looking toward the viewer need painting.
  function solid(shape: Point[], base: number, top: number, lid: string, side: string, edge = '#c7e3ea') {
    shape.forEach((p, i) => {
      const q = shape[(i + 1) % shape.length];
      if ((q[0] - p[0]) * dy - (q[1] - p[1]) * dx <= 0) return;
      art += `<polygon points="${[project(p, base), project(q, base), project(q, top), project(p, top)].join(' ')}" fill="${side}" stroke="#102a3b" stroke-width="1"/>`;
    });
    art += polygon(shape, top, lid, edge);
  }
  const hull: Point[] = carrier
    ? [
        [12, -25],
        [75, -33],
        [L * 0.59, -33],
        [L * 0.65, -25],
        [L - 32, -25],
        [L - 10, -17],
        [L - 10, 17],
        [L - 32, 25],
        [L * 0.64, 25],
        [L * 0.54, 33],
        [40, 33],
        [12, 24],
      ]
    : [
        [14, -beam * 0.55],
        [L * 0.18, -beam * 0.9],
        [L * 0.58, -beam],
        [L * 0.8, -beam * 0.76],
        [L - 20, -beam * 0.32],
        [L - 9, 0],
        [L - 20, beam * 0.32],
        [L * 0.8, beam * 0.76],
        [L * 0.58, beam],
        [L * 0.18, beam * 0.9],
        [14, beam * 0.55],
      ];
  art += polygon(hull, -3, '#001a32aa', '#a1fcff');
  if (sub) {
    art += `<ellipse cx="${L / 2}" cy="${center}" rx="${L / 2 - 10}" ry="${beam * widthScale}" fill="#113447" stroke="#49c5ce" stroke-width="3"/>`;
    art += polygon(rect(42, 0, 14, 56), 0, '#224e61');
    art += `<ellipse cx="${L * 0.52}" cy="${center - 4}" rx="${L * 0.41}" ry="${11 * widthScale}" fill="${paint ?? '#567d91'}"/>`;
    art += line([L * 0.25, -7], [L * 0.78, -7], 1, '#bce3e5', 3);
    art += polygon(hull, 0, '#00799466');
  } else {
    solid(hull, 0, 2, '#c55649', '#f57052', '#cf6049');
    solid(hull, 2, level, paint ?? (carrier ? '#40566c' : '#668396'), '#223d52');
  }
  if (carrier) {
    for (const y of [-18, 18]) art += line([22, y], [L - 18, y], level, '#f3f4df', 3);
    for (let x = 25; x < L - 30; x += 30) art += line([x, 0], [x + 15, 0], level, '#ffce5e', 4);
    for (let x = 35; x < 90; x += 10) art += line([x, -13], [x, 13], level, '#dce9ed');
    for (const x of [120, 178, 236]) {
      art += polygon(
        [
          [x - 16, 4],
          [x - 10, 4],
          [x + 2, 13],
          [x + 5, 5],
          [x + 19, 0],
          [x + 5, -5],
          [x + 2, -13],
          [x - 10, -4],
          [x - 16, -4],
        ],
        level,
        '#d2e6ed',
        '#112c42',
      );
    }
  } else if (!sub) {
    const turret = (x: number, dir: number) => {
      solid(rect(x, 0, 25, 24), level, level + 5, '#aec7ce', '#27465b');
      for (const y of [-5, 5]) art += line([x, y], [x + dir * L * 0.1, y], level + 5, '#172a3a', 4);
    };
    turret(L * 0.23, -1);
    turret(L * 0.73, 1);
    if (model === 1) turret(L * 0.63, 1);
    art += line([L * 0.32, beam * 0.72], [L * 0.6, beam * 0.72], level, '#ffd28c', 3);
  }
  const x = L * (carrier ? 0.68 : 0.48),
    y = carrier ? -7 : 0;
  const w = Math.min(L * 0.22, 62);
  solid(rect(x, y, w, sub ? 14 : 26), level, level + 7, '#b4ced5', '#365366');
  solid(
    rect(x + 3, y, w * 0.7, sub ? 11 : 19),
    level + 7,
    level + 12,
    sub ? '#648598' : '#e0ecec',
    '#132c45',
  );
  const height = level + (carrier ? 17 : 22);
  const mast: Point = [x + 3, y];
  art += `<path d="M${project(mast, level + 12)} L${project(mast, height)}" stroke="#122a3b" stroke-width="4"/>`;
  art += `<path d="M${project(mast, height)} h-22 l4,6 -4,6 h22Z" fill="${flags[livery.flag][1]}" stroke="#14283a"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L} 100" preserveAspectRatio="none" stroke-linejoin="round">${art}</svg>`;
  const url = 'data:image/svg+xml,' + encodeURIComponent(svg);
  cache.set(key, url);
  return url;
}
