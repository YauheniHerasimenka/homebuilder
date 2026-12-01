import { orientation, wallCorners, type WallGeometry } from './geometry';
import type { Point, Wall } from './types';

/** Прямоугольник на плане, мм */
export interface PlanRect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface FoundationSettings {
  enabled: boolean;
  /** Толщина плиты, мм */
  thickness: number;
  /** Низ плиты ниже уровня земли на, мм (0 — плита лежит на земле) */
  depth: number;
  /** Выступ плиты за наружные грани стен, мм (0 — плита ровно по кладке) */
  overhang: number;
  /** Считать песчано-щебёночную подушку под плитой */
  cushionEnabled: boolean;
  /** Толщина песчано-щебёночной подушки, мм */
  cushion: number;
  /** Насколько подушка шире плиты с каждой стороны, мм */
  cushionExtra: number;
  /** Запас бетона, % */
  reservePct: number;
}

export const DEFAULT_FOUNDATION: FoundationSettings = {
  enabled: true,
  thickness: 300,
  depth: 150,
  overhang: 0,
  cushionEnabled: false,
  cushion: 300,
  cushionExtra: 300,
  reservePct: 3,
};

/** Коэффициент уплотнения сыпучих для подушки (заказывают больше, чем объём в теле) */
export const CUSHION_COMPACTION = 1.2;

export interface FoundationResult {
  /** Плита как набор непересекающихся прямоугольников */
  slab: PlanRect[];
  /** Контур плиты — отрезки для отрисовки */
  outline: [Point, Point][];
  cushion: PlanRect[];
  areaM2: number;
  perimeterM: number;
  concreteM3: number;
  concreteToBuyM3: number;
  cushionM3: number;
  cushionToBuyM3: number;
  excavationM3: number;
  /** Верх и низ плиты относительно земли, мм */
  top: number;
  bottom: number;
  /** Низ подушки относительно земли, мм */
  cushionBottom: number;
  /** Стены образуют замкнутый контур (иначе плита — только под стенами) */
  closed: boolean;
  warnings: string[];
}

const EPS = 0.5;

export interface Grid {
  xs: number[];
  ys: number[];
  /** inside[i][j] — ячейка [xs[i], xs[i+1]] × [ys[j], ys[j+1]] */
  inside: boolean[][];
}

const uniq = (v: number[]) => v.sort((a, b) => a - b).filter((x, i, arr) => i === 0 || x - arr[i - 1] > EPS);

export function rectGrid(rects: PlanRect[], pad = 0): Grid {
  let xs = uniq(rects.flatMap((r) => [r.x0, r.x1]));
  let ys = uniq(rects.flatMap((r) => [r.y0, r.y1]));
  if (pad) {
    xs = [xs[0] - pad, ...xs, xs[xs.length - 1] + pad];
    ys = [ys[0] - pad, ...ys, ys[ys.length - 1] + pad];
  }
  const inside = xs.slice(0, -1).map((_, i) =>
    ys.slice(0, -1).map((__, j) => {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const cy = (ys[j] + ys[j + 1]) / 2;
      return rects.some((r) => cx > r.x0 && cx < r.x1 && cy > r.y0 && cy < r.y1);
    }),
  );
  return { xs, ys, inside };
}

/** Ячейки сетки → прямоугольники (соседние по x ячейки в строке склеиваются). */
export function gridRects(g: Grid): PlanRect[] {
  const out: PlanRect[] = [];
  for (let j = 0; j < g.ys.length - 1; j++) {
    let start = -1;
    for (let i = 0; i <= g.xs.length - 1; i++) {
      const on = i < g.xs.length - 1 && g.inside[i][j];
      if (on && start < 0) start = i;
      if (!on && start >= 0) {
        out.push({ x0: g.xs[start], x1: g.xs[i], y0: g.ys[j], y1: g.ys[j + 1] });
        start = -1;
      }
    }
  }
  return out;
}

function gridArea(g: Grid): number {
  let a = 0;
  for (let i = 0; i < g.xs.length - 1; i++)
    for (let j = 0; j < g.ys.length - 1; j++) if (g.inside[i][j]) a += (g.xs[i + 1] - g.xs[i]) * (g.ys[j + 1] - g.ys[j]);
  return a;
}

/** Граница области: стороны ячеек, за которыми снаружи. */
export function gridOutline(g: Grid): [Point, Point][] {
  const nx = g.xs.length - 1;
  const ny = g.ys.length - 1;
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && g.inside[i][j];
  const segs: [Point, Point][] = [];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      if (!g.inside[i][j]) continue;
      const [x0, x1, y0, y1] = [g.xs[i], g.xs[i + 1], g.ys[j], g.ys[j + 1]];
      if (!at(i - 1, j)) segs.push([{ x: x0, y: y0 }, { x: x0, y: y1 }]);
      if (!at(i + 1, j)) segs.push([{ x: x1, y: y0 }, { x: x1, y: y1 }]);
      if (!at(i, j - 1)) segs.push([{ x: x0, y: y0 }, { x: x1, y: y0 }]);
      if (!at(i, j + 1)) segs.push([{ x: x0, y: y1 }, { x: x1, y: y1 }]);
    }
  }
  return segs;
}

const segLength = (s: [Point, Point]) => Math.hypot(s[1].x - s[0].x, s[1].y - s[0].y);

const grow = (rects: PlanRect[], d: number) => rects.map((r) => ({ x0: r.x0 - d, x1: r.x1 + d, y0: r.y0 - d, y1: r.y1 + d }));

/**
 * Пятно дома: стены + всё, что они замыкают.
 * Сетка по граням стен, заливка «снаружи» от края; не залитое — внутри дома.
 */
export function houseFootprint(walls: Wall[], geometry: Map<number, WallGeometry>): { rects: PlanRect[]; closed: boolean } {
  const wallRects: PlanRect[] = [];
  for (const w of walls) {
    const g = geometry.get(w.id);
    if (!g || orientation(w) === 'other') continue;
    const c = wallCorners(g);
    wallRects.push({
      x0: Math.min(...c.map((p) => p.x)),
      x1: Math.max(...c.map((p) => p.x)),
      y0: Math.min(...c.map((p) => p.y)),
      y1: Math.max(...c.map((p) => p.y)),
    });
  }
  if (!wallRects.length) return { rects: [], closed: false };

  const g = rectGrid(wallRects, 1000);
  const nx = g.xs.length - 1;
  const ny = g.ys.length - 1;
  const outside = g.inside.map((col) => col.map(() => false));
  const stack: [number, number][] = [[0, 0]];
  outside[0][0] = true;
  while (stack.length) {
    const [i, j] = stack.pop()!;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const a = i + di;
      const b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= ny || outside[a][b] || g.inside[a][b]) continue;
      outside[a][b] = true;
      stack.push([a, b]);
    }
  }

  let closed = false;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      if (!g.inside[i][j] && !outside[i][j]) closed = true;
      g.inside[i][j] = !outside[i][j];
    }
  }
  return { rects: gridRects(g), closed };
}

export function computeFoundation(
  walls: Wall[],
  geometry: Map<number, WallGeometry>,
  fs: FoundationSettings,
  /** Дополнительные участки плиты (терраса и т.п.) — добавляются к плите под домом как есть, без выступа */
  extra: PlanRect[] = [],
): FoundationResult | null {
  if (!fs.enabled) return null;
  const { rects, closed } = houseFootprint(walls, geometry);
  const extraRects = extra
    .map((r) => ({ x0: Math.min(r.x0, r.x1), x1: Math.max(r.x0, r.x1), y0: Math.min(r.y0, r.y1), y1: Math.max(r.y0, r.y1) }))
    .filter((r) => r.x1 - r.x0 > EPS && r.y1 - r.y0 > EPS);
  const slabRects = [...grow(rects, fs.overhang), ...extraRects];
  if (!slabRects.length) return null;

  const slabGrid = rectGrid(slabRects);
  const cushionGrid = fs.cushionEnabled ? rectGrid(grow(slabRects, fs.cushionExtra)) : null;
  const cushion = fs.cushionEnabled ? fs.cushion : 0;
  const outline = gridOutline(slabGrid);
  const area = gridArea(slabGrid);
  const cushionArea = cushionGrid ? gridArea(cushionGrid) : 0;

  const concreteM3 = (area * fs.thickness) / 1e9;
  const cushionM3 = (cushionArea * cushion) / 1e9;
  // котлован: под подушку, если она есть, иначе под плиту
  const pitArea = cushionGrid ? cushionArea : area;
  const top = -fs.depth + fs.thickness;
  const warnings: string[] = [];
  if (rects.length && !closed) warnings.push('Стены не образуют замкнутый контур — плита посчитана только под стенами.');
  if (walls.some((w) => orientation(w) === 'other')) warnings.push('Косые стены в плиту пока не попадают.');
  if (top < 0) warnings.push('Верх плиты ниже уровня земли — кладку лучше поднимать над землёй на 150–300 мм.');

  return {
    slab: gridRects(slabGrid),
    outline,
    cushion: cushionGrid ? gridRects(cushionGrid) : [],
    areaM2: area / 1e6,
    perimeterM: outline.reduce((a, s) => a + segLength(s), 0) / 1000,
    concreteM3,
    concreteToBuyM3: concreteM3 * (1 + fs.reservePct / 100),
    cushionM3,
    cushionToBuyM3: cushionM3 * CUSHION_COMPACTION,
    excavationM3: (pitArea * Math.max(0, fs.depth + cushion)) / 1e9,
    top,
    bottom: -fs.depth,
    cushionBottom: -fs.depth - cushion,
    closed,
    warnings,
  };
}
