import type { ProjectEstimate } from './estimate';
import { rowSpan } from './geometry';
import type { Wall } from './types';

/** Отсечная гидроизоляция под стенами и растворная постель под первый ряд. */
export interface BaseCourseSettings {
  waterproofing: boolean;
  /** Слоёв рулонной гидроизоляции */
  layers: number;
  /** Выпуск полосы за грань стены с каждой стороны, мм */
  margin: number;
  /** Толщина одного слоя, мм (для высоты в 3D) */
  layerThickness: number;
  /** Нахлёсты стыков полос, % */
  lapPct: number;
  rollWidth: number;
  rollLength: number;

  mortar: boolean;
  /** Толщина растворной постели под первый ряд, мм */
  mortarThickness: number;
  /** Расход сухой смеси на 1 м³ раствора, кг */
  mortarKgPerM3: number;
  mortarBagKg: number;
  mortarReservePct: number;
}

export const DEFAULT_BASE_COURSE: BaseCourseSettings = {
  waterproofing: true,
  layers: 2,
  margin: 50,
  layerThickness: 4,
  lapPct: 10,
  rollWidth: 1000,
  rollLength: 10000,

  mortar: true,
  mortarThickness: 20,
  mortarKgPerM3: 1800,
  mortarBagKg: 25,
  mortarReservePct: 10,
};

export interface StripGroup {
  /** Ширина полосы, мм */
  width: number;
  /** Длина под стенами (один слой, без нахлёстов), м */
  lengthM: number;
  /** Полос из ширины рулона */
  stripsPerRoll: number;
  rolls: number;
}

export interface BaseSegment {
  wallId: number;
  x0: number;
  x1: number;
}

export interface BaseCourseResult {
  strips: StripGroup[];
  waterproofAreaM2: number;
  rolls: number;
  mortarM3: number;
  mortarKg: number;
  mortarBags: number;
  /** Высота гидроизоляции + постели: на столько поднимается кладка, мм */
  height: number;
  waterproofHeight: number;
  /** Выпуск гидроизоляции за грань стены, мм */
  margin: number;
  /** Где лежит гидроизоляция (весь первый ряд, включая под дверями) */
  waterproofSegments: BaseSegment[];
  /** Где раствор (только под блоками первого ряда) */
  mortarSegments: BaseSegment[];
}

export function computeBaseCourse(est: ProjectEstimate, walls: Wall[], s: BaseCourseSettings): BaseCourseResult | null {
  if ((!s.waterproofing && !s.mortar) || !est.walls.length) return null;

  const byWidth = new Map<number, number>();
  const wpSegs: BaseSegment[] = [];
  const mortarSegs: BaseSegment[] = [];
  let mortarVol = 0;

  for (const wr of est.walls) {
    const w = walls.find((x) => x.id === wr.wallId);
    const g = est.geometry.get(wr.wallId);
    if (!w || !g) continue;
    const T = w.block.thickness;

    const sp = rowSpan(g, 0);
    const width = T + 2 * s.margin;
    byWidth.set(width, (byWidth.get(width) ?? 0) + (sp.x1 - sp.x0));
    wpSegs.push({ wallId: w.id, x0: sp.x0, x1: sp.x1 });

    const first = wr.layout.rows[0];
    for (const p of first?.pieces ?? []) {
      if (p.y > 0.5) continue;
      mortarVol += p.length * T * s.mortarThickness;
      const last = mortarSegs[mortarSegs.length - 1];
      if (last && last.wallId === w.id && p.x - last.x1 < 10) last.x1 = p.x + p.length;
      else mortarSegs.push({ wallId: w.id, x0: p.x, x1: p.x + p.length });
    }
  }

  const k = 1 + s.lapPct / 100;
  const strips: StripGroup[] = [];
  let area = 0;
  let rolls = 0;
  if (s.waterproofing) {
    for (const [width, len] of [...byWidth.entries()].sort((a, b) => b[0] - a[0])) {
      const stripsPerRoll = Math.max(1, Math.floor(s.rollWidth / width));
      const metres = (len / 1000) * s.layers * k;
      const r = Math.ceil(metres / ((stripsPerRoll * s.rollLength) / 1000));
      strips.push({ width, lengthM: len / 1000, stripsPerRoll, rolls: r });
      area += (len * width * s.layers * k) / 1e6;
      rolls += r;
    }
  }

  const mortarM3 = s.mortar ? (mortarVol / 1e9) * (1 + s.mortarReservePct / 100) : 0;
  const mortarKg = mortarM3 * s.mortarKgPerM3;
  const wpH = s.waterproofing ? s.layers * s.layerThickness : 0;

  return {
    strips,
    waterproofAreaM2: area,
    rolls,
    mortarM3,
    mortarKg,
    mortarBags: Math.ceil(mortarKg / s.mortarBagKg),
    height: wpH + (s.mortar ? s.mortarThickness : 0),
    waterproofHeight: wpH,
    margin: s.margin,
    waterproofSegments: s.waterproofing ? wpSegs : [],
    mortarSegments: s.mortar ? mortarSegs : [],
  };
}
