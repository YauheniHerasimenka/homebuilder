import { gridOutline, gridRects, houseFootprint, rectGrid, type PlanRect } from './foundation';
import type { WallGeometry } from './geometry';
import { mergeRects } from './heating';
import type { Point, Wall } from './types';

/** Отрезок мауэрлата, нарисованный вручную (по оси), мм */
export interface MauerlatSeg {
  id: number;
  a: Point;
  b: Point;
}

/**
 * Мауэрлат по наружному периметру поверх армопояса.
 * Брус — цельный; «доски» — пакет из нескольких досок плашмя, сшитых между собой, стыки вразбежку.
 */
export type MauerlatKind = 'beam' | 'boards';

export interface MauerlatSettings {
  enabled: boolean;
  /** Автоматически по наружному периметру (ручные отрезки добавляются к нему) */
  auto: boolean;
  kind: MauerlatKind;
  /** Брус: ширина (лежит на стене) × высота, мм */
  beamWidth: number;
  beamHeight: number;
  /** Доски: ширина, толщина и число слоёв */
  boardWidth: number;
  boardThickness: number;
  boards: number;
  /** Отступ от наружной грани стены, мм */
  outerOffset: number;
  /** Длина пиломатериала, мм */
  stockLength: number;
  /** Нахлёст на стыках бруса («в полдерева»), мм */
  joinLap: number;
  reservePct: number;

  /** Шпильки в армопояс */
  studD: number;
  studStep: number;
  /** Заделка шпильки в армопояс, мм */
  studEmbed: number;
  /** Длина шпильки в продаже, мм */
  studStock: number;

  /** Сшивка досок — шаг в ряду, рядов на слой */
  fastenerStep: number;
  fastenerRows: number;

  waterproofing: boolean;
  /** Выпуск гидроизоляции за мауэрлат с каждой стороны, мм */
  wpMargin: number;
  wpRollWidth: number;
  wpRollLength: number;

  antiseptic: boolean;
  /** Расход антисептика, л/м² */
  antisepticLPerM2: number;
}

export const DEFAULT_MAUERLAT: MauerlatSettings = {
  enabled: true,
  auto: true,
  kind: 'beam',
  beamWidth: 150,
  beamHeight: 150,
  boardWidth: 150,
  boardThickness: 50,
  boards: 3,
  outerOffset: 50,
  stockLength: 6000,
  joinLap: 300,
  reservePct: 5,
  studD: 12,
  studStep: 1000,
  studEmbed: 200,
  studStock: 1000,
  fastenerStep: 300,
  fastenerRows: 2,
  waterproofing: true,
  wpMargin: 50,
  wpRollWidth: 1000,
  wpRollLength: 10000,
  antiseptic: true,
  antisepticLPerM2: 0.3,
};

export interface MauerlatResult {
  kind: MauerlatKind;
  /** Полоса мауэрлата по периметру на плане (для 3D) */
  rects: PlanRect[];
  /** Ручные отрезки */
  segs: MauerlatSeg[];
  /** Длина по периметру / вручную, м */
  autoM: number;
  manualM: number;
  width: number;
  height: number;
  /** Длина по оси, м */
  lengthM: number;
  corners: number;
  volumeM3: number;
  /** Брус: штук; доски: штук */
  pieces: number;
  pieceLabel: string;
  studs: number;
  studLength: number;
  studRods: number;
  nuts: number;
  washers: number;
  fasteners: number;
  wpLengthM: number;
  wpRolls: number;
  antisepticL: number;
}

/** Прямоугольник целиком внутри пятна (сетка g) */
function covered(g: ReturnType<typeof rectGrid>, r: PlanRect) {
  if (r.x0 < g.xs[0] - 0.5 || r.x1 > g.xs[g.xs.length - 1] + 0.5) return false;
  if (r.y0 < g.ys[0] - 0.5 || r.y1 > g.ys[g.ys.length - 1] + 0.5) return false;
  for (let i = 0; i < g.xs.length - 1; i++) {
    if (g.xs[i + 1] <= r.x0 + 0.5 || g.xs[i] >= r.x1 - 0.5) continue;
    for (let j = 0; j < g.ys.length - 1; j++) {
      if (g.ys[j + 1] <= r.y0 + 0.5 || g.ys[j] >= r.y1 - 0.5) continue;
      if (!g.inside[i][j]) return false;
    }
  }
  return true;
}

/** Полоса шириной w на расстоянии a от края пятна (внутрь). */
export function insetBand(foot: PlanRect[], a: number, w: number): PlanRect[] {
  if (!foot.length) return [];
  const fg = rectGrid(foot);
  const xs = [...new Set(fg.xs.flatMap((x) => [x + a, x - a, x + a + w, x - a - w]))].sort((p, q) => p - q);
  const ys = [...new Set(fg.ys.flatMap((y) => [y + a, y - a, y + a + w, y - a - w]))].sort((p, q) => p - q);
  const inside = xs.slice(0, -1).map((_, i) =>
    ys.slice(0, -1).map((__, j) => {
      const cell = { x0: xs[i], x1: xs[i + 1], y0: ys[j], y1: ys[j + 1] };
      const grow = (d: number) => ({ x0: cell.x0 - d, x1: cell.x1 + d, y0: cell.y0 - d, y1: cell.y1 + d });
      // внутри отступа a, но не глубже a + w
      return covered(fg, grow(a)) && !covered(fg, grow(a + w));
    }),
  );
  // склеиваем куски сетки в цельные отрезки (иначе в 3D видны лишние рёбра)
  return mergeRects(gridRects({ xs, ys, inside }));
}

/** Внешние углы контура (вершины, где сходятся горизонталь и вертикаль) */
function countCorners(foot: PlanRect[]) {
  const segs = gridOutline(rectGrid(foot));
  const key = (x: number, y: number) => `${Math.round(x)}:${Math.round(y)}`;
  const h = new Set<string>();
  const v = new Set<string>();
  for (const [a, b] of segs) {
    const set = Math.abs(a.y - b.y) < 0.5 ? h : v;
    set.add(key(a.x, a.y));
    set.add(key(b.x, b.y));
  }
  let n = 0;
  for (const k of h) if (v.has(k)) n++;
  return n;
}

export function computeMauerlat(
  walls: Wall[],
  geometry: Map<number, WallGeometry>,
  s: MauerlatSettings,
  segs: MauerlatSeg[] = [],
): MauerlatResult | null {
  if (!s.enabled) return null;
  const width = s.kind === 'beam' ? s.beamWidth : s.boardWidth;
  const height = s.kind === 'beam' ? s.beamHeight : s.boardThickness * s.boards;

  let rects: PlanRect[] = [];
  let autoMm = 0;
  let corners = 0;
  if (s.auto && walls.length) {
    const { rects: foot, closed } = houseFootprint(walls, geometry);
    if (closed && foot.length) {
      rects = insetBand(foot, s.outerOffset, width);
      autoMm = rects.reduce((a, r) => a + (r.x1 - r.x0) * (r.y1 - r.y0), 0) / width;
      corners = countCorners(foot);
    }
  }
  const manualMm = segs.reduce((a, g) => a + Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y), 0);
  if (autoMm + manualMm < 1) return null;
  // у каждого ручного отрезка — два узла (стыки/примыкания)
  corners += 2 * segs.length;
  const lengthMm = autoMm + manualMm;
  const lengthM = lengthMm / 1000;
  const k = 1 + s.reservePct / 100;

  // брус: стыки «в полдерева» с нахлёстом; доски: каждый слой — полная длина, стыки вразбежку
  let pieces: number;
  let pieceLabel: string;
  if (s.kind === 'beam') {
    pieces = Math.ceil(((lengthMm + corners * s.joinLap) / (s.stockLength - s.joinLap)) * k);
    pieceLabel = `брус ${s.beamWidth}×${s.beamHeight}×${s.stockLength}`;
  } else {
    pieces = Math.ceil(((lengthMm * s.boards) / s.stockLength) * k);
    pieceLabel = `доска ${s.boardThickness}×${s.boardWidth}×${s.stockLength}`;
  }
  const volumeM3 = (pieces * s.stockLength * width * height) / 1e9;

  // шпильки: через шаг + у каждого угла
  const studs = Math.ceil(autoMm / s.studStep) + segs.reduce((a, g) => a + Math.ceil(Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) / s.studStep), 0) + corners;
  const studLength = s.studEmbed + height + 50; // заделка + мауэрлат + шайба с гайкой
  const perRod = Math.max(1, Math.floor(s.studStock / studLength));

  const fasteners =
    s.kind === 'boards' ? Math.ceil(lengthMm / s.fastenerStep) * s.fastenerRows * Math.max(0, s.boards - 1) : 0;

  const wpWidth = width + 2 * s.wpMargin;
  const stripsPerRoll = Math.max(1, Math.floor(s.wpRollWidth / wpWidth));
  const wpLengthM = s.waterproofing ? lengthM * 1.1 : 0;
  const wpRolls = s.waterproofing ? Math.ceil(wpLengthM / ((stripsPerRoll * s.wpRollLength) / 1000)) : 0;

  // все грани пиломатериала
  const surface = s.kind === 'beam' ? 2 * (width + height) * lengthMm * k : 2 * (width + s.boardThickness) * lengthMm * s.boards * k;
  return {
    kind: s.kind,
    rects,
    segs,
    autoM: autoMm / 1000,
    manualM: manualMm / 1000,
    width,
    height,
    lengthM,
    corners,
    volumeM3,
    pieces,
    pieceLabel,
    studs,
    studLength,
    studRods: Math.ceil(studs / perRod),
    nuts: studs,
    washers: studs,
    fasteners,
    wpLengthM,
    wpRolls,
    antisepticL: s.antiseptic ? (surface / 1e6) * s.antisepticLPerM2 : 0,
  };
}
