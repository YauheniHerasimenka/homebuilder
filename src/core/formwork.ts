import type { FoundationResult } from './foundation';
import { packBars } from './rebar';
import type { Point } from './types';

export type FormworkMaterial = 'board' | 'sheet';

export interface FormworkSettings {
  enabled: boolean;
  material: FormworkMaterial;
  /** Щит выше плиты на, мм */
  extraHeight: number;
  boardWidth: number;
  boardThickness: number;
  boardLength: number;
  /** Лист фанеры/ОСП: длина и ширина, толщина, мм */
  sheetLength: number;
  sheetWidth: number;
  sheetThickness: number;
  /** Брусок для кольев и подкосов (сечение квадратное), мм */
  barSection: number;
  /** Шаг кольев вдоль щита, мм */
  stakeStep: number;
  /** Заглубление кольев в грунт, мм */
  stakeInGround: number;
  /** Шаг подкосов, мм */
  braceStep: number;
  reservePct: number;
}

export const DEFAULT_FORMWORK: FormworkSettings = {
  enabled: true,
  material: 'board',
  extraHeight: 50,
  boardWidth: 150,
  boardThickness: 25,
  boardLength: 6000,
  sheetLength: 2500,
  sheetWidth: 1250,
  sheetThickness: 18,
  barSection: 50,
  stakeStep: 700,
  stakeInGround: 500,
  braceStep: 1000,
  reservePct: 10,
};

export interface FormworkSide {
  a: Point;
  b: Point;
  length: number;
}

export interface FormworkResult {
  sides: FormworkSide[];
  perimeterM: number;
  /** Высота щита, мм */
  height: number;
  areaM2: number;
  /** Доски: рядов по высоте, штук к покупке, объём */
  boardRows: number;
  boards: number;
  boardsM3: number;
  /** Листы: полос из листа, полос нужно, листов к покупке */
  stripsPerSheet: number;
  strips: number;
  sheets: number;
  stakes: number;
  stakeLength: number;
  braces: number;
  braceLength: number;
  /** Колышки-упоры под подкосы */
  pegs: number;
  pegLength: number;
  /** Брусок на колья, подкосы и упоры, м и м³ */
  barM: number;
  barM3: number;
  /** Всего пиломатериала (доска + брусок), м³ */
  lumberM3: number;
  screws: number;
}

type ShieldParams = Pick<
  FormworkSettings,
  'material' | 'boardWidth' | 'boardThickness' | 'boardLength' | 'sheetLength' | 'sheetWidth'
>;

/**
 * Щиты высотой H на прямые участки runs (мм):
 * доски — рядами по высоте, целые + обрезки под раскрой; листы — распускаются на полосы высотой H.
 */
export function shields(runs: number[], H: number, s: ShieldParams, k: number) {
  const boardRows = Math.ceil(H / s.boardWidth);
  let boards = 0;
  if (s.material === 'board') {
    let full = 0;
    const cuts: number[] = [];
    for (const len of runs) {
      for (let r = 0; r < boardRows; r++) {
        const n = Math.floor(len / s.boardLength);
        full += n;
        const rest = len - n * s.boardLength;
        if (rest > 1) cuts.push(rest);
      }
    }
    boards = Math.ceil((full + packBars(cuts, s.boardLength)) * k);
  }
  const boardsM3 = (boards * s.boardLength * s.boardWidth * s.boardThickness) / 1e9;

  const stripsPerSheet = Math.max(1, Math.floor(s.sheetWidth / H));
  let strips = 0;
  if (s.material === 'sheet') {
    const cuts: number[] = [];
    for (const len of runs) {
      const n = Math.floor(len / s.sheetLength);
      strips += n;
      const rest = len - n * s.sheetLength;
      if (rest > 1) cuts.push(rest);
    }
    strips += packBars(cuts, s.sheetLength);
  }
  const sheets = s.material === 'sheet' ? Math.ceil((strips / stripsPerSheet) * k) : 0;
  return { boardRows, boards, boardsM3, stripsPerSheet, strips, sheets };
}

/** Склеить отрезки контура (стороны ячеек) в прямые стороны плиты. */
export function mergeSides(outline: [Point, Point][]): FormworkSide[] {
  const lines = new Map<string, [number, number][]>();
  for (const [p, q] of outline) {
    const horiz = Math.abs(p.y - q.y) < 0.5;
    const key = horiz ? `h${Math.round(p.y)}` : `v${Math.round(p.x)}`;
    const iv: [number, number] = horiz ? [Math.min(p.x, q.x), Math.max(p.x, q.x)] : [Math.min(p.y, q.y), Math.max(p.y, q.y)];
    const list = lines.get(key) ?? [];
    list.push(iv);
    lines.set(key, list);
  }
  const sides: FormworkSide[] = [];
  for (const [key, ivs] of lines) {
    const horiz = key[0] === 'h';
    const c = Number(key.slice(1));
    const merged: [number, number][] = [];
    for (const [a, b] of ivs.sort((x, y) => x[0] - y[0])) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1] + 0.5) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    for (const [a, b] of merged) {
      sides.push({
        a: horiz ? { x: a, y: c } : { x: c, y: a },
        b: horiz ? { x: b, y: c } : { x: c, y: b },
        length: b - a,
      });
    }
  }
  return sides;
}

export function computeFormwork(f: FoundationResult, thickness: number, s: FormworkSettings): FormworkResult | null {
  if (!s.enabled) return null;
  const sides = mergeSides(f.outline);
  if (!sides.length) return null;

  const H = thickness + s.extraHeight;
  const k = 1 + s.reservePct / 100;
  const perimeter = sides.reduce((a, x) => a + x.length, 0);

  const runs = sides.map((x) => x.length);
  const { boardRows, boards, boardsM3, stripsPerSheet, strips, sheets } = shields(runs, H, s, k);

  // Колья, подкосы, упоры
  const stakes = sides.reduce((a, x) => a + Math.ceil(x.length / s.stakeStep) + 1, 0);
  const stakeLength = H + s.stakeInGround;
  const braces = sides.reduce((a, x) => a + Math.ceil(x.length / s.braceStep), 0);
  const braceLength = Math.round(Math.max(600, 1.5 * H + 200));
  const pegs = braces;
  const pegLength = Math.max(400, s.stakeInGround);
  const barM = (stakes * stakeLength + braces * braceLength + pegs * pegLength) / 1000;
  const barM3 = ((barM * 1000 * s.barSection * s.barSection) / 1e9) * k;

  const screws = Math.ceil((s.material === 'board' ? boardRows * stakes * 2 : stakes * 4) + braces * 4);

  return {
    sides,
    perimeterM: perimeter / 1000,
    height: H,
    areaM2: (perimeter * H) / 1e6,
    boardRows,
    boards,
    boardsM3,
    stripsPerSheet,
    strips,
    sheets,
    stakes: Math.ceil(stakes * k),
    stakeLength,
    braces: Math.ceil(braces * k),
    braceLength,
    pegs: Math.ceil(pegs * k),
    pegLength,
    barM: barM * k,
    barM3,
    lumberM3: boardsM3 + barM3,
    screws: Math.ceil(screws * k),
  };
}

// ---------------------------------------------------------------- армопояс

export interface RingFormworkSettings {
  enabled: boolean;
  material: FormworkMaterial;
  /** Заход щита вниз на кладку (крепление к стене), мм */
  overlap: number;
  boardWidth: number;
  boardThickness: number;
  boardLength: number;
  sheetLength: number;
  sheetWidth: number;
  sheetThickness: number;
  barSection: number;
  /** Шаг стоек с каждой стороны, мм */
  postStep: number;
  /** Шаг поперечных стяжек поверху, мм */
  tieStep: number;
  reservePct: number;
}

export const DEFAULT_RING_FORMWORK: RingFormworkSettings = {
  enabled: true,
  material: 'board',
  overlap: 100,
  boardWidth: 150,
  boardThickness: 25,
  boardLength: 6000,
  sheetLength: 2500,
  sheetWidth: 1250,
  sheetThickness: 18,
  barSection: 50,
  postStep: 700,
  tieStep: 700,
  reservePct: 10,
};

export interface RingFormworkResult {
  lengthM: number;
  /** Высота щита, мм */
  height: number;
  /** Площадь щитов с двух сторон, м² */
  areaM2: number;
  boardRows: number;
  boards: number;
  boardsM3: number;
  stripsPerSheet: number;
  strips: number;
  sheets: number;
  posts: number;
  postLength: number;
  ties: number;
  /** Длина стяжки зависит от толщины стены — берём наибольшую */
  tieLength: number;
  barM: number;
  barM3: number;
  lumberM3: number;
  screws: number;
}

export interface RingSpan {
  /** Длина армопояса на стене, мм */
  length: number;
  /** Высота армопояса, мм */
  height: number;
  /** Толщина стены, мм */
  thickness: number;
}

/** Опалубка монолитного армопояса: щиты с двух сторон каждой стены, стойки и стяжки поверху. */
export function computeRingFormwork(spans: RingSpan[], s: RingFormworkSettings): RingFormworkResult | null {
  if (!s.enabled || !spans.length) return null;
  const k = 1 + s.reservePct / 100;
  const H = Math.max(...spans.map((x) => x.height)) + s.overlap;
  const runs = spans.flatMap((x) => [x.length, x.length]);
  const total = spans.reduce((a, x) => a + x.length, 0);
  const sh = shields(runs, H, s, k);

  const shieldT = s.material === 'board' ? s.boardThickness : s.sheetThickness;
  let posts = 0;
  let ties = 0;
  let tieM = 0;
  let tieLength = 0;
  for (const x of spans) {
    const nPosts = Math.ceil(x.length / s.postStep) + 1;
    posts += 2 * nPosts;
    const nTies = Math.ceil(x.length / s.tieStep) + 1;
    const tl = x.thickness + 2 * (shieldT + s.barSection) + 100;
    ties += nTies;
    tieM += nTies * tl;
    tieLength = Math.max(tieLength, tl);
  }
  const postLength = H + 100;
  const barM = ((posts * postLength + tieM) / 1000) * k;
  const barM3 = (barM * 1000 * s.barSection * s.barSection) / 1e9;
  const screws = Math.ceil(((s.material === 'board' ? posts * sh.boardRows : posts * 2) + ties * 4) * k);

  return {
    lengthM: total / 1000,
    height: H,
    areaM2: (2 * total * H) / 1e6,
    ...sh,
    posts: Math.ceil(posts * k),
    postLength,
    ties: Math.ceil(ties * k),
    tieLength,
    barM,
    barM3,
    lumberM3: sh.boardsM3 + barM3,
    screws,
  };
}
