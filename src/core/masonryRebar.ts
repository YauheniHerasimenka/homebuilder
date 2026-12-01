import type { ProjectEstimate } from './estimate';
import type { WallGeometry } from './geometry';
import type { Rect } from './layout';
import { kgPerM, packBars, splitBar, type RebarDiameter, type RebarItem, type RebarLine } from './rebar';
import type { Wall } from './types';

export interface MasonryRebarSettings {
  enabled: boolean;
  /** Диаметр арматуры в штробах, мм */
  diameter: number;
  /** Армировать каждый N-й ряд, начиная с первого */
  everyNthRow: number;
  /** Армировать ряд под окнами */
  underWindows: boolean;
  /** Заход армирования за край окна в каждую сторону, мм */
  windowExt: number;
  /** С какой толщины стены класть 2 прутка (тоньше — 1), мм */
  twoBarsFrom: number;
  /** Перемычки из U-блоков: прутков и диаметр */
  lintelBars: number;
  lintelDiameter: number;
  /** Отступ прутка перемычки от торцов, мм */
  lintelEndCover: number;
  /** Сумма толщин стенок U-блока (внутренняя полость = толщина − это), мм */
  uWalls: number;
  /** Толщина дна U-блока, мм */
  uBottom: number;
  lapD: number;
  stockLength: number;
  reservePct: number;
}

export const DEFAULT_MASONRY_REBAR: MasonryRebarSettings = {
  enabled: true,
  diameter: 8,
  everyNthRow: 4,
  underWindows: true,
  windowExt: 500,
  twoBarsFrom: 250,
  lintelBars: 2,
  lintelDiameter: 12,
  lintelEndCover: 30,
  uWalls: 150,
  uBottom: 70,
  lapD: 40,
  stockLength: 11700,
  reservePct: 5,
};

/** Прутки в штробе — на этом расстоянии от граней стены, мм */
const GROOVE_EDGE = 60;

export interface MasonryRebarResult {
  items: RebarItem[];
  byDiameter: RebarDiameter[];
  totalKg: number;
  totalKgToBuy: number;
  /** Длина штроб (на каждый пруток — своя штроба), м */
  grooveM: number;
  /** Сколько рядов армируется по стенам (макс. по дому) */
  reinforcedRows: number[];
  lintelConcreteM3: number;
  /** Линии для 3D; y — от низа кладки */
  lines: RebarLine[];
}

type Interval = [number, number];

function merge(iv: Interval[], gap: number): Interval[] {
  const out: Interval[] = [];
  for (const [a, b] of [...iv].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + gap) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

function intersect(a: Interval[], b: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const [a0, a1] of a)
    for (const [b0, b1] of b) {
      const lo = Math.max(a0, b0);
      const hi = Math.min(a1, b1);
      if (hi - lo > 1) out.push([lo, hi]);
    }
  return out;
}

/** Точка на стене: along — вдоль кладки, across — поперёк от оси. */
function at(g: WallGeometry, along: number, across: number) {
  return {
    x: g.origin.x + g.dir.x * along - g.dir.y * across,
    y: g.origin.y + g.dir.y * along + g.dir.x * across,
  };
}

interface Acc {
  totalM: number;
  fullBars: number;
  cuts: number[];
}

export function computeMasonryRebar(
  est: ProjectEstimate,
  walls: Wall[],
  joint: number,
  s: MasonryRebarSettings,
): MasonryRebarResult | null {
  if (!s.enabled || !est.walls.length) return null;
  const S = s.stockLength;
  const acc = new Map<number, Acc>();
  const lines: RebarLine[] = [];
  const reinforced = new Set<number>();

  const addBar = (d: number, length: number) => {
    let a = acc.get(d);
    if (!a) acc.set(d, (a = { totalM: 0, fullBars: 0, cuts: [] }));
    const sp = splitBar(length, S, s.lapD * d);
    a.totalM += sp.total / 1000;
    a.fullBars += sp.full;
    a.cuts.push(sp.last);
    return sp.total / 1000;
  };

  let rowsM = 0;
  let rowsCount = 0;
  let windowM = 0;
  let windowCount = 0;
  let grooveM = 0;

  for (const wr of est.walls) {
    const w = walls.find((x) => x.id === wr.wallId);
    const g = est.geometry.get(wr.wallId);
    if (!w || !g) continue;
    const T = w.block.thickness;
    const bars = T >= s.twoBarsFrom ? 2 : 1;
    const offsets = bars === 2 ? [T / 2 - GROOVE_EDGE, -(T / 2 - GROOVE_EDGE)] : [0];
    const rows = wr.layout.rows;

    // Участки ряда, где под верхней гранью есть кладка на полную высоту ряда
    const solid = (r: number): Interval[] => {
      const row = rows[r];
      const top = row.y + row.height;
      return merge(
        row.pieces.filter((p) => Math.abs(p.y + p.height - top) < 1).map((p) => [p.x, p.x + p.length] as Interval),
        joint + 1,
      ).filter(([a, b]) => b - a >= 300);
    };

    const lay = (r: number, ivs: Interval[], kind: 'row' | 'window') => {
      const y = rows[r].y + rows[r].height;
      for (const [a, b] of ivs) {
        for (const off of offsets) {
          const m = addBar(s.diameter, b - a);
          grooveM += (b - a) / 1000;
          if (kind === 'row') rowsM += m;
          else windowM += m;
          lines.push({ a: at(g, a, off), b: at(g, b, off), y });
        }
        if (kind === 'row') rowsCount += bars;
        else windowCount += bars;
      }
    };

    // Каждый N-й ряд с первого; верхний ряд не армируем (там будет армопояс)
    const regular = new Set<number>();
    for (let r = 0; r < rows.length - 1; r += Math.max(1, s.everyNthRow)) {
      regular.add(r);
      reinforced.add(r);
      lay(r, solid(r), 'row');
    }

    // Подоконный ряд: верх ряда — ближайший шов не выше низа окна
    if (s.underWindows) {
      const byRow = new Map<number, Interval[]>();
      for (const o of est.openings.filter((x) => x.wallId === wr.wallId && x.kind === 'window')) {
        let r = -1;
        rows.forEach((row, i) => {
          if (row.y + row.height <= o.rect.y0 + 1) r = i;
        });
        if (r < 0 || regular.has(r)) continue;
        const list = byRow.get(r) ?? [];
        list.push([Math.max(0, o.rect.x0 - s.windowExt), Math.min(g.length, o.rect.x1 + s.windowExt)]);
        byRow.set(r, list);
      }
      for (const [r, ivs] of byRow) lay(r, intersect(solid(r), merge(ivs, 0)), 'window');
    }
  }

  // Перемычки из U-блоков
  let lintelM = 0;
  let lintelCount = 0;
  let lintelConcrete = 0;
  for (const { wallId, rect } of est.lintels) {
    const w = walls.find((x) => x.id === wallId);
    const g = est.geometry.get(wallId);
    if (!w || !g) continue;
    const len = rect.x1 - rect.x0 - 2 * s.lintelEndCover;
    if (len <= 0) continue;
    const cavity = Math.max(0, w.block.thickness - s.uWalls);
    const n = Math.max(1, s.lintelBars);
    for (let i = 0; i < n; i++) {
      lintelM += addBar(s.lintelDiameter, len);
      const off = n === 1 ? 0 : -cavity / 2 + 30 + ((cavity - 60) * i) / (n - 1);
      lines.push({
        a: at(g, rect.x0 + s.lintelEndCover, off),
        b: at(g, rect.x1 - s.lintelEndCover, off),
        y: rect.y0 + s.uBottom + 30,
      });
    }
    lintelCount += n;
    lintelConcrete += ((rect.x1 - rect.x0) * cavity * Math.max(0, rect.y1 - rect.y0 - s.uBottom)) / 1e9;
  }

  const items: RebarItem[] = [];
  if (rowsCount) items.push({ name: `Ряды кладки (каждый ${s.everyNthRow}-й)`, diameter: s.diameter, count: rowsCount, totalM: rowsM, kg: rowsM * kgPerM(s.diameter) });
  if (windowCount) items.push({ name: 'Под окнами', diameter: s.diameter, count: windowCount, totalM: windowM, kg: windowM * kgPerM(s.diameter) });
  if (lintelCount) items.push({ name: 'Перемычки (U-блоки)', diameter: s.lintelDiameter, count: lintelCount, totalM: lintelM, kg: lintelM * kgPerM(s.lintelDiameter) });

  const k = 1 + s.reservePct / 100;
  const byDiameter: RebarDiameter[] = [...acc.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([d, a]) => {
      const kg = a.totalM * kgPerM(d);
      return { diameter: d, totalM: a.totalM, kg, stockBars: Math.ceil((a.fullBars + packBars(a.cuts, S)) * k), kgToBuy: kg * k };
    });

  return {
    items,
    byDiameter,
    totalKg: byDiameter.reduce((x, d) => x + d.kg, 0),
    totalKgToBuy: byDiameter.reduce((x, d) => x + d.kgToBuy, 0),
    grooveM,
    reinforcedRows: [...reinforced].sort((a, b) => a - b),
    lintelConcreteM3: lintelConcrete,
    lines,
  };
}

export type { Rect };
