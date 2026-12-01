import type { ProjectEstimate, RingKind } from './estimate';
import type { WallGeometry } from './geometry';
import { kgPerM, packBars, splitBar, type RebarDiameter, type RebarItem, type RebarLine } from './rebar';
import type { Wall } from './types';

export interface RingSettings {
  enabled: boolean;
  kind: RingKind;
  /** Высота монолитного армопояса, мм (U-блоки — по высоте блока) */
  height: number;
  /** Продольных прутков (половина снизу, половина сверху) */
  bars: number;
  barDiameter: number;
  stirrupDiameter: number;
  stirrupStep: number;
  /** Защитный слой, мм */
  cover: number;
  /** U-блок: сумма толщин боковых стенок и толщина дна, мм */
  uWalls: number;
  uBottom: number;
  lapD: number;
  stockLength: number;
  concreteReservePct: number;
  reservePct: number;
}

export const DEFAULT_RING: RingSettings = {
  enabled: true,
  kind: 'u',
  height: 250,
  bars: 4,
  barDiameter: 12,
  stirrupDiameter: 6,
  stirrupStep: 300,
  cover: 30,
  uWalls: 150,
  uBottom: 70,
  lapD: 40,
  stockLength: 11700,
  concreteReservePct: 3,
  reservePct: 5,
};

/** Крюки хомута, мм на оба конца */
const STIRRUP_HOOKS = 160;

export interface RingCalc {
  lengthM: number;
  concreteM3: number;
  concreteToBuyM3: number;
  /** Монолит: площадь опалубки с двух сторон, м² */
  formworkM2: number;
  items: RebarItem[];
  byDiameter: RebarDiameter[];
  totalKg: number;
  totalKgToBuy: number;
  /** Линии для 3D, y — от низа кладки */
  lines: RebarLine[];
}

function at(g: WallGeometry, along: number, across: number) {
  return {
    x: g.origin.x + g.dir.x * along - g.dir.y * across,
    y: g.origin.y + g.dir.y * along + g.dir.x * across,
  };
}

export function computeRing(est: ProjectEstimate, walls: Wall[], rs: RingSettings): RingCalc | null {
  if (!rs.enabled || !est.rings.length) return null;
  const S = rs.stockLength;
  const c = rs.cover;
  const acc = new Map<number, { totalM: number; fullBars: number; cuts: number[] }>();
  const add = (d: number, length: number, split: boolean) => {
    let a = acc.get(d);
    if (!a) acc.set(d, (a = { totalM: 0, fullBars: 0, cuts: [] }));
    if (split) {
      const sp = splitBar(length, S, rs.lapD * d);
      a.totalM += sp.total / 1000;
      a.fullBars += sp.full;
      a.cuts.push(sp.last);
      return sp.total / 1000;
    }
    a.totalM += length / 1000;
    a.cuts.push(Math.min(length, S));
    return length / 1000;
  };

  let lengthMM = 0;
  let concrete = 0;
  let formwork = 0;
  let barsM = 0;
  let barsCount = 0;
  let stirrupsM = 0;
  let stirrupsCount = 0;
  const lines: RebarLine[] = [];

  for (const r of est.rings) {
    const w = walls.find((x) => x.id === r.wallId);
    const g = est.geometry.get(r.wallId);
    if (!w || !g) continue;
    const len = r.rect.x1 - r.rect.x0;
    const T = w.block.thickness;
    const isU = r.kind === 'u';
    const innerW = isU ? Math.max(0, T - rs.uWalls) : T;
    const innerBottom = r.rect.y0 + (isU ? rs.uBottom : 0);
    const innerH = Math.max(0, r.rect.y1 - innerBottom);
    lengthMM += len;
    concrete += (len * innerW * innerH) / 1e9;
    if (!isU) formwork += (2 * len * (r.rect.y1 - r.rect.y0)) / 1e6;

    // Продольные: в углах/примыканиях — заход внахлёст в соседнюю стену
    const lap = rs.lapD * rs.barDiameter;
    const ends = (g.startKind !== 'free' ? 1 : 0) + (g.endKind !== 'free' ? 1 : 0);
    const barLen = len - 2 * c + ends * lap;
    const n = Math.max(2, rs.bars);
    const bottomN = Math.ceil(n / 2);
    const rowsOf = [
      { k: bottomN, y: innerBottom + c },
      { k: n - bottomN, y: r.rect.y1 - c },
    ];
    for (const row of rowsOf) {
      for (let i = 0; i < row.k; i++) {
        barsM += add(rs.barDiameter, barLen, true);
        barsCount++;
        const off = row.k === 1 ? 0 : -(innerW / 2 - c) + ((innerW - 2 * c) * i) / (row.k - 1);
        lines.push({ a: at(g, r.rect.x0 + c, off), b: at(g, r.rect.x1 - c, off), y: row.y });
      }
    }

    // Хомуты
    const sw = Math.max(0, innerW - 2 * c);
    const sh = Math.max(0, innerH - 2 * c);
    if (sw > 0 && sh > 0) {
      const count = Math.floor((len - 2 * 50) / rs.stirrupStep) + 1;
      const sLen = 2 * (sw + sh) + STIRRUP_HOOKS;
      for (let i = 0; i < count; i++) add(rs.stirrupDiameter, sLen, false);
      stirrupsM += (count * sLen) / 1000;
      stirrupsCount += count;
      for (let i = 0; i < count; i++) {
        const along = r.rect.x0 + 50 + (count > 1 ? ((len - 100) * i) / (count - 1) : (len - 100) / 2);
        const y0 = innerBottom + c;
        const y1 = r.rect.y1 - c;
        const pl = at(g, along, -sw / 2);
        const pr = at(g, along, sw / 2);
        // в 3D хомут показываем нижней и верхней перекладиной (линии у нас горизонтальные)
        lines.push({ a: pl, b: pr, y: y0 }, { a: pl, b: pr, y: y1 });
      }
    }
  }

  const items: RebarItem[] = [];
  if (barsCount) items.push({ name: 'Продольные', diameter: rs.barDiameter, count: barsCount, totalM: barsM, kg: barsM * kgPerM(rs.barDiameter) });
  if (stirrupsCount) items.push({ name: 'Хомуты', diameter: rs.stirrupDiameter, count: stirrupsCount, totalM: stirrupsM, kg: stirrupsM * kgPerM(rs.stirrupDiameter) });

  const k = 1 + rs.reservePct / 100;
  const byDiameter: RebarDiameter[] = [...acc.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([d, a]) => {
      const kg = a.totalM * kgPerM(d);
      return { diameter: d, totalM: a.totalM, kg, stockBars: Math.ceil((a.fullBars + packBars(a.cuts, S)) * k), kgToBuy: kg * k };
    });

  return {
    lengthM: lengthMM / 1000,
    concreteM3: concrete,
    concreteToBuyM3: concrete * (1 + rs.concreteReservePct / 100),
    formworkM2: formwork,
    items,
    byDiameter,
    totalKg: byDiameter.reduce((x, d) => x + d.kg, 0),
    totalKgToBuy: byDiameter.reduce((x, d) => x + d.kgToBuy, 0),
    lines,
  };
}
