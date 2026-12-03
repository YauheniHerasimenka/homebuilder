import type { BaseCourseSettings } from './baseCourse';
import type { Room } from './rooms';

/** Пирог пола на плите: плёнка → утеплитель → (сетка + трубы тёплого пола) → стяжка. */
export interface ScreedSettings {
  enabled: boolean;
  /** Поднимать окна: чистый пол = утеплитель + стяжка, проёмы считаются от него */
  autoLift: boolean;

  /** Стяжка под трубы тёплого пола: толщина = Ø трубы + слой над трубой */
  heated: boolean;
  pipeDiameter: number;
  /** Стяжки над трубой, мм */
  coverAbovePipe: number;
  /** Толщина стяжки без тёплого пола, мм */
  thickness: number;
  /** Сухой смеси на 1 м² при слое 10 мм, кг */
  mixKgPerM2Per10mm: number;
  bagKg: number;
  /** Фиброволокно, кг на 1 м³ */
  fiberKgPerM3: number;
  reservePct: number;

  insulation: boolean;
  insulationThickness: number;
  sheetLength: number;
  sheetWidth: number;
  insulationReservePct: number;

  /** Плёнка 200 мкм под стяжку */
  film: boolean;
  filmOverlapPct: number;
  /** Завод плёнки на стены, мм */
  filmUpturn: number;

  /** Демпферная лента по периметру комнат */
  damper: boolean;
  damperRollM: number;

  /** Сетка под трубы (к ней крепят трубу) */
  mesh: boolean;
  meshLength: number;
  meshWidth: number;
  /** Нахлёст карт, мм */
  meshOverlap: number;
}

export const DEFAULT_SCREED: ScreedSettings = {
  enabled: true,
  autoLift: true,

  heated: true,
  pipeDiameter: 16,
  coverAbovePipe: 45,
  thickness: 50,
  mixKgPerM2Per10mm: 20,
  bagKg: 25,
  fiberKgPerM3: 0.9,
  reservePct: 5,

  insulation: true,
  insulationThickness: 100,
  sheetLength: 1200,
  sheetWidth: 600,
  insulationReservePct: 5,

  film: true,
  filmOverlapPct: 10,
  filmUpturn: 100,

  damper: true,
  damperRollM: 25,

  mesh: true,
  meshLength: 2000,
  meshWidth: 1000,
  meshOverlap: 100,
};

/** Толщина стяжки, мм */
export const screedThickness = (s: ScreedSettings) => (s.heated ? s.pipeDiameter + s.coverAbovePipe : s.thickness);

/** Пирог пола от верха плиты до чистого пола, мм */
export const floorBuildUp = (s: ScreedSettings) =>
  s.enabled ? screedThickness(s) + (s.insulation ? s.insulationThickness : 0) : 0;

/** Высота гидроизоляции + постели под первым рядом (низ кладки над плитой), мм */
export const baseCourseHeight = (b: BaseCourseSettings) =>
  (b.waterproofing ? b.layers * b.layerThickness : 0) + (b.mortar ? b.mortarThickness : 0);

/** Чистый пол над низом кладки, мм: пирог пола минус подъём кладки на гидроизоляцию и раствор */
export const autoFloorOffset = (s: ScreedSettings, b: BaseCourseSettings) =>
  Math.max(0, Math.round(floorBuildUp(s) - baseCourseHeight(b)));

export interface ScreedResult {
  areaM2: number;
  perimeterM: number;
  thickness: number;
  buildUp: number;
  volumeM3: number;
  volumeToBuyM3: number;
  mixKg: number;
  bags: number;
  fiberKg: number;
  insulationM2: number;
  insulationM3: number;
  insulationSheets: number;
  filmM2: number;
  damperM: number;
  damperRolls: number;
  meshCards: number;
  rooms: number;
}

export function computeScreed(rooms: Room[], s: ScreedSettings): ScreedResult | null {
  if (!s.enabled || !rooms.length) return null;
  const area = rooms.reduce((a, r) => a + r.areaM2, 0);
  const perimeter = rooms.reduce((a, r) => a + r.sides.reduce((x, sd) => x + sd.length, 0), 0) / 1000;
  const thickness = screedThickness(s);
  const volume = (area * thickness) / 1000;
  const k = 1 + s.reservePct / 100;
  const mixKg = area * (thickness / 10) * s.mixKgPerM2Per10mm * k;

  const insM2 = s.insulation ? area * (1 + s.insulationReservePct / 100) : 0;
  const sheetM2 = (s.sheetLength * s.sheetWidth) / 1e6;
  const meshCell = ((s.meshLength - s.meshOverlap) * (s.meshWidth - s.meshOverlap)) / 1e6;

  return {
    areaM2: area,
    perimeterM: perimeter,
    thickness,
    buildUp: floorBuildUp(s),
    volumeM3: volume,
    volumeToBuyM3: volume * k,
    mixKg,
    bags: Math.ceil(mixKg / s.bagKg),
    fiberKg: volume * k * s.fiberKgPerM3,
    insulationM2: insM2,
    insulationM3: (insM2 * s.insulationThickness) / 1000,
    insulationSheets: s.insulation ? Math.ceil(insM2 / sheetM2) : 0,
    filmM2: s.film ? area * (1 + s.filmOverlapPct / 100) + (perimeter * s.filmUpturn) / 1000 : 0,
    damperM: s.damper ? perimeter * 1.05 : 0,
    damperRolls: s.damper ? Math.ceil((perimeter * 1.05) / s.damperRollM) : 0,
    meshCards: s.mesh && s.heated && meshCell > 0 ? Math.ceil(area / meshCell) : 0,
    rooms: rooms.length,
  };
}
