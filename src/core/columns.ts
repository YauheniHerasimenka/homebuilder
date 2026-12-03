import type { WallGeometry } from './geometry';
import type { Rect } from './layout';
import { kgPerM, packBars, splitBar, type RebarDiameter } from './rebar';
import type { Column, Point, Wall } from './types';

/** Монолитные железобетонные колонны: бетон, арматура (продольная + хомуты), опалубка. */
export interface ColumnSettings {
  /** Размер новой колонны вне стены, мм (в стене — по толщине стены) */
  defaultSize: number;
  bars: number;
  barD: number;
  stirrupD: number;
  stirrupStep: number;
  /** Защитный слой, мм */
  cover: number;
  /** Выпуски продольной арматуры вниз (в плиту) и вверх (в армопояс), в диаметрах */
  anchorD: number;
  concreteReservePct: number;
  rebarReservePct: number;
}

export const DEFAULT_COLUMNS: ColumnSettings = {
  defaultSize: 300,
  bars: 4,
  barD: 12,
  stirrupD: 6,
  stirrupStep: 200,
  cover: 30,
  anchorD: 40,
  concreteReservePct: 5,
  rebarReservePct: 3,
};

export interface ColumnCalc {
  id: number;
  height: number;
  /** В какой стене стоит (null — отдельно стоящая) */
  wallId: number | null;
  volumeM3: number;
  formworkM2: number;
  stirrups: number;
}

export interface ColumnsResult {
  items: ColumnCalc[];
  concreteM3: number;
  concreteToBuyM3: number;
  formworkM2: number;
  byDiameter: RebarDiameter[];
  rebarKg: number;
}

/** Прямоугольник колонны на плане */
export const columnRect = (c: Column) => ({ x0: c.x - c.w / 2, x1: c.x + c.w / 2, y0: c.y - c.d / 2, y1: c.y + c.d / 2 });

/**
 * Участок стены, который занимает колонна: вдоль стены (в координатах кладки) и по высоте.
 * null — колонна не пересекает стену.
 */
export function columnInWall(c: Column, g: WallGeometry, height: number): Rect | null {
  const r = columnRect(c);
  const pts: Point[] = [
    { x: r.x0, y: r.y0 },
    { x: r.x1, y: r.y0 },
    { x: r.x1, y: r.y1 },
    { x: r.x0, y: r.y1 },
  ];
  const n = { x: -g.dir.y, y: g.dir.x };
  const along = pts.map((p) => (p.x - g.origin.x) * g.dir.x + (p.y - g.origin.y) * g.dir.y);
  const across = pts.map((p) => (p.x - g.origin.x) * n.x + (p.y - g.origin.y) * n.y);
  const t = g.thickness / 2;
  if (Math.max(...across) <= -t + 1 || Math.min(...across) >= t - 1) return null;
  const x0 = Math.max(0, Math.min(...along));
  const x1 = Math.min(g.length, Math.max(...along));
  if (x1 - x0 < 1) return null;
  return { x0, x1, y0: 0, y1: height };
}

export function computeColumns(
  columns: Column[],
  walls: Wall[],
  geometry: Map<number, WallGeometry>,
  /** Высота по умолчанию (кладка), мм */
  defaultHeight: number,
  s: ColumnSettings,
  stockLength: number,
  /** Высота по умолчанию у отдельно стоящей колонны — до верха армопояса (под мауэрлат) */
  freeHeight = defaultHeight,
): ColumnsResult | null {
  if (!columns.length) return null;
  const items: ColumnCalc[] = [];
  const bars: number[] = [];
  const stirrups: number[] = [];
  let full = 0;
  let barM = 0;
  let stirM = 0;

  for (const c of columns) {
    const inWall = walls.some((w) => {
      const g = geometry.get(w.id);
      return g && columnInWall(c, g, 1);
    });
    const h = c.height ?? (inWall ? defaultHeight : freeHeight);
    let wallId: number | null = null;
    let alongInWall = 0;
    for (const w of walls) {
      const g = geometry.get(w.id);
      const r = g && columnInWall(c, g, h);
      if (r) {
        wallId = w.id;
        alongInWall = Math.max(alongInWall, r.x1 - r.x0);
      }
    }
    // опалубка: отдельно стоящая — 4 стороны; в стене — две стороны по граням стены
    const formwork = wallId == null ? (2 * (c.w + c.d) * h) / 1e6 : (2 * alongInWall * h) / 1e6;

    const L = h + 2 * s.anchorD * s.barD;
    for (let i = 0; i < s.bars; i++) {
      const sp = splitBar(L, stockLength, s.anchorD * s.barD);
      full += sp.full;
      bars.push(sp.last);
      barM += sp.total / 1000;
    }
    const nSt = Math.floor(h / s.stirrupStep) + 1;
    const stLen = 2 * (c.w - 2 * s.cover + (c.d - 2 * s.cover)) + 2 * 10 * s.stirrupD;
    for (let i = 0; i < nSt; i++) stirrups.push(stLen);
    stirM += (nSt * stLen) / 1000;

    items.push({ id: c.id, height: h, wallId, volumeM3: (c.w * c.d * h) / 1e9, formworkM2: formwork, stirrups: nSt });
  }

  const k = 1 + s.rebarReservePct / 100;
  const byDiameter: RebarDiameter[] = [];
  const add = (d: number, m: number, fullBars: number, cuts: number[]) => {
    const cur = byDiameter.find((x) => x.diameter === d);
    const kg = m * kgPerM(d);
    const stock = Math.ceil((fullBars + packBars(cuts, stockLength)) * k);
    if (cur) {
      cur.totalM += m;
      cur.kg += kg;
      cur.kgToBuy += kg * k;
      cur.stockBars = Math.ceil((cur.stockBars / k + fullBars + packBars(cuts, stockLength)) * k);
    } else byDiameter.push({ diameter: d, totalM: m, kg, stockBars: stock, kgToBuy: kg * k });
  };
  add(s.barD, barM, full, bars);
  add(s.stirrupD, stirM, 0, stirrups);
  byDiameter.sort((a, b) => b.diameter - a.diameter);

  const concrete = items.reduce((a, i) => a + i.volumeM3, 0);
  return {
    items,
    concreteM3: concrete,
    concreteToBuyM3: concrete * (1 + s.concreteReservePct / 100),
    formworkM2: items.reduce((a, i) => a + i.formworkM2, 0),
    byDiameter,
    rebarKg: byDiameter.reduce((a, d) => a + d.kgToBuy, 0),
  };
}
