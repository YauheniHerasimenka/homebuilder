import type { PlanRect } from './foundation';
import type { Point } from './types';

export interface RebarSettings {
  enabled: boolean;
  /** Диаметр рабочей арматуры сеток, мм */
  diameter: number;
  /** Шаг стержней, мм */
  step: number;
  /** Защитный слой бетона, мм */
  cover: number;
  /** Сеток: 1 (только нижняя) или 2 (нижняя и верхняя) */
  meshes: number;
  /** Нахлёст при стыковке, в диаметрах */
  lapD: number;
  /** Длина прутка с базы, мм */
  stockLength: number;
  /** П-образные по торцам плиты */
  uBars: boolean;
  uDiameter: number;
  /** Длина ноги П-образного (заход в сетку), мм */
  uLeg: number;
  /** Фиксаторы верхней сетки («лягушки»), шт на м² */
  supportsPerM2: number;
  supportDiameter: number;
  /** Запас на арматуру, % */
  reservePct: number;
}

export const DEFAULT_REBAR: RebarSettings = {
  enabled: true,
  diameter: 12,
  step: 200,
  cover: 40,
  meshes: 2,
  lapD: 40,
  stockLength: 11700,
  uBars: true,
  uDiameter: 12,
  uLeg: 400,
  supportsPerM2: 1,
  supportDiameter: 10,
  reservePct: 5,
};

/** Масса 1 м арматуры, кг (ρ = 7850 кг/м³) */
export const kgPerM = (d: number) => (Math.PI * d * d * 7850) / 4 / 1e6;

/** Вязальная проволока 1,2 мм: ~0,3 м на узел */
const WIRE_KG_PER_KNOT = 0.3 * 0.00888;

export interface RebarItem {
  name: string;
  diameter: number;
  /** Стержней (для сеток — плетей до стыковки) */
  count: number;
  totalM: number;
  kg: number;
}

export interface RebarDiameter {
  diameter: number;
  totalM: number;
  kg: number;
  /** Прутков по stockLength к покупке (с раскроем и запасом) */
  stockBars: number;
  kgToBuy: number;
}

export interface RebarLine {
  a: Point;
  b: Point;
  /** Высота стержня относительно земли, мм */
  y: number;
}

export interface RebarResult {
  items: RebarItem[];
  byDiameter: RebarDiameter[];
  totalKg: number;
  totalKgToBuy: number;
  knots: number;
  wireKg: number;
  lines: RebarLine[];
}

/** Отрезки линии через объединение прямоугольников. along='x' — горизонтальная линия на высоте pos. */
export function lineSegments(rects: PlanRect[], along: 'x' | 'y', pos: number): [number, number][] {
  const iv = rects
    .filter((r) => (along === 'x' ? r.y0 <= pos && pos <= r.y1 : r.x0 <= pos && pos <= r.x1))
    .map((r) => (along === 'x' ? [r.x0, r.x1] : [r.y0, r.y1]) as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of iv) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 0.5) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Стержень длиной L из прутков S с нахлёстом lap: целые прутки + последний кусок под раскрой. */
export function splitBar(L: number, S: number, lap: number): { full: number; last: number; total: number } {
  if (L <= S) return { full: 0, last: L, total: L };
  const n = 1 + Math.ceil((L - S) / (S - lap));
  const last = L - (n - 1) * (S - lap);
  return { full: n - 1, last, total: (n - 1) * S + last };
}

/** Раскрой кусков из прутков длиной S (первый подходящий, крупные первыми). */
export function packBars(pieces: number[], S: number): number {
  const bins: number[] = [];
  for (const p of [...pieces].sort((a, b) => b - a)) {
    const i = bins.findIndex((free) => free >= p);
    if (i >= 0) bins[i] -= p;
    else bins.push(S - p);
  }
  return bins.length;
}

interface Acc {
  totalM: number;
  fullBars: number;
  cuts: number[];
}

export function computeRebar(
  slab: PlanRect[],
  perimeterM: number,
  thickness: number,
  bottom: number,
  rs: RebarSettings,
): RebarResult | null {
  if (!rs.enabled || !slab.length) return null;
  const d = rs.diameter;
  const c = rs.cover;
  const S = rs.stockLength;
  const lap = rs.lapD * d;

  const minX = Math.min(...slab.map((r) => r.x0));
  const maxX = Math.max(...slab.map((r) => r.x1));
  const minY = Math.min(...slab.map((r) => r.y0));
  const maxY = Math.max(...slab.map((r) => r.y1));
  const area = slab.reduce((a, r) => a + (r.x1 - r.x0) * (r.y1 - r.y0), 0);

  const acc = new Map<number, Acc>();
  const add = (dia: number, length: number, splitLong: boolean) => {
    let a = acc.get(dia);
    if (!a) acc.set(dia, (a = { totalM: 0, fullBars: 0, cuts: [] }));
    if (splitLong) {
      const s = splitBar(length, S, rs.lapD * dia);
      a.totalM += s.total / 1000;
      a.fullBars += s.full;
      a.cuts.push(s.last);
    } else {
      a.totalM += length / 1000;
      a.cuts.push(Math.min(length, S));
    }
  };

  const items: RebarItem[] = [];
  const lines: RebarLine[] = [];

  // Уровни слоёв: в каждой сетке стержни X снизу, Y сверху (нижняя) и наоборот (верхняя).
  const levels: { name: string; yX: number; yY: number }[] = [
    { name: 'Нижняя сетка', yX: bottom + c + d / 2, yY: bottom + c + (3 * d) / 2 },
  ];
  if (rs.meshes >= 2) {
    const top = bottom + thickness;
    levels.push({ name: 'Верхняя сетка', yX: top - c - d / 2, yY: top - c - (3 * d) / 2 });
  }

  const positions = (from: number, to: number) => {
    const span = to - from - 2 * c;
    if (span <= 0) return [];
    const n = Math.ceil(span / rs.step) + 1;
    return Array.from({ length: n }, (_, i) => from + c + (span * i) / (n - 1));
  };

  for (const lvl of levels) {
    let count = 0;
    let totalM = 0;
    for (const along of ['x', 'y'] as const) {
      const ps = along === 'x' ? positions(minY, maxY) : positions(minX, maxX);
      const y = along === 'x' ? lvl.yX : lvl.yY;
      for (const pos of ps) {
        for (const [s0, s1] of lineSegments(slab, along, pos)) {
          const a0 = s0 + c;
          const a1 = s1 - c;
          if (a1 - a0 < 100) continue;
          count++;
          const before = acc.get(d)?.totalM ?? 0;
          add(d, a1 - a0, true);
          totalM += (acc.get(d)!.totalM - before);
          lines.push(
            along === 'x'
              ? { a: { x: a0, y: pos }, b: { x: a1, y: pos }, y }
              : { a: { x: pos, y: a0 }, b: { x: pos, y: a1 }, y },
          );
        }
      }
    }
    items.push({ name: lvl.name, diameter: d, count, totalM, kg: totalM * kgPerM(d) });
  }

  if (rs.uBars && rs.meshes >= 2) {
    const count = Math.ceil((perimeterM * 1000) / rs.step);
    const len = thickness - 2 * c + 2 * rs.uLeg;
    for (let i = 0; i < count; i++) add(rs.uDiameter, len, false);
    const totalM = (count * len) / 1000;
    items.push({ name: 'П-образные по торцам', diameter: rs.uDiameter, count, totalM, kg: totalM * kgPerM(rs.uDiameter) });
  }

  if (rs.meshes >= 2 && rs.supportsPerM2 > 0) {
    const count = Math.ceil((area / 1e6) * rs.supportsPerM2);
    const len = 2 * (thickness - 2 * c) + 400;
    for (let i = 0; i < count; i++) add(rs.supportDiameter, len, false);
    const totalM = (count * len) / 1000;
    items.push({
      name: 'Фиксаторы верхней сетки',
      diameter: rs.supportDiameter,
      count,
      totalM,
      kg: totalM * kgPerM(rs.supportDiameter),
    });
  }

  const k = 1 + rs.reservePct / 100;
  const byDiameter: RebarDiameter[] = [...acc.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([dia, a]) => {
      const kg = a.totalM * kgPerM(dia);
      return {
        diameter: dia,
        totalM: a.totalM,
        kg,
        stockBars: Math.ceil((a.fullBars + packBars(a.cuts, S)) * k),
        kgToBuy: kg * k,
      };
    });

  const knots = Math.round(rs.meshes * (area / (rs.step * rs.step)));
  return {
    items,
    byDiameter,
    totalKg: byDiameter.reduce((s, x) => s + x.kg, 0),
    totalKgToBuy: byDiameter.reduce((s, x) => s + x.kgToBuy, 0),
    knots,
    wireKg: knots * WIRE_KG_PER_KNOT,
    lines,
  };
}
