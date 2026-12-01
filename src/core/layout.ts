import type { LayoutSettings, WallInput } from './types';

/** Прямоугольник в координатах развёртки стены: x — вдоль кладки, y — от низа кладки, мм. */
export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface RowPiece {
  x: number;
  y: number;
  length: number;
  height: number;
}

export interface RowLayout {
  index: number;
  y: number;
  height: number;
  pieces: RowPiece[];
  /** Число непрерывных участков кладки в ряду (между ними — проёмы/перемычки) */
  bands: number;
}

export interface WallLayout {
  rows: RowLayout[];
  /** Полосы тоньше MIN_STRIP над/под проёмами — не блоки, а клей/раствор */
  thinStrips: number;
}

const EPS = 0.5;
/** Полоса кладки тоньше этого по высоте блоками не заполняется, мм */
export const MIN_STRIP = 50;

/**
 * Куски на участке [a, b] по сетке ряда: блоки начинаются в phase + k·(L + шов).
 * Сетка общая для всего ряда, поэтому вертикальные швы не зависят от проёмов, а у краёв проёма блоки подрезаются.
 * Слишком короткий кусок на краю участка объединяется с соседним, и оба делятся поровну.
 */
export function gridPieces(
  a: number,
  b: number,
  phase: number,
  blockLength: number,
  joint: number,
  minPiece: number,
): { x: number; length: number }[] {
  const pitch = blockLength + joint;
  const out: { x: number; length: number }[] = [];
  for (let i = Math.floor((a - phase) / pitch); ; i++) {
    const s = phase + i * pitch;
    if (s >= b - EPS) break;
    const x0 = Math.max(s, a);
    const x1 = Math.min(s + blockLength, b);
    if (x1 - x0 > EPS) out.push({ x: x0, length: x1 - x0 });
  }

  const n = out.length;
  if (n >= 2 && out[n - 1].length < minPiece) {
    const p = out[n - 2];
    const sum = out[n - 1].x + out[n - 1].length - p.x - joint;
    const l1 = Math.floor(sum / 2);
    out.splice(n - 2, 2, { x: p.x, length: l1 }, { x: p.x + l1 + joint, length: sum - l1 });
  }
  if (out.length >= 2 && out[0].length < minPiece) {
    const p = out[0];
    const sum = out[1].x + out[1].length - p.x - joint;
    const l1 = Math.floor(sum / 2);
    out.splice(0, 2, { x: p.x, length: l1 }, { x: p.x + l1 + joint, length: sum - l1 });
  }
  return out;
}

/** Длины кусков ряда стены без проёмов (first — первый добор для смещения, 0 — с целого блока). */
export function rowPieceLengths(
  wallLength: number,
  first: number,
  blockLength: number,
  joint: number,
  minPiece: number,
): number[] {
  return gridPieces(0, wallLength, rowPhase(first, blockLength), blockLength, joint, minPiece).map((p) => p.length);
}

export const rowPhase = (first: number, L: number) => (first > EPS && first < L - EPS ? first - L : 0);

/** Свободные по высоте полосы ряда [y0, y1] за вычетом препятствий. */
function freeBands(y0: number, y1: number, cover: Rect[]): [number, number][] {
  let bands: [number, number][] = [[y0, y1]];
  for (const o of cover) {
    const next: [number, number][] = [];
    for (const [a, b] of bands) {
      if (o.y1 <= a + EPS || o.y0 >= b - EPS) {
        next.push([a, b]);
        continue;
      }
      if (o.y0 > a + EPS) next.push([a, o.y0]);
      if (o.y1 < b - EPS) next.push([o.y1, b]);
    }
    bands = next;
  }
  return bands;
}

const sameBands = (a: [number, number][], b: [number, number][]) =>
  a.length === b.length && a.every(([x, y], i) => Math.abs(x - b[i][0]) < EPS && Math.abs(y - b[i][1]) < EPS);

/** Раскладка стены по рядам с перевязкой; obstacles — проёмы и перемычки (там блоков нет). */
/** Кладка ряда: от x0 до x1 и фаза сетки блоков (блоки начинаются в phase + k·шаг). */
export interface RowSpan {
  x0: number;
  x1: number;
  phase: number;
}

export function layoutWall(
  wall: WallInput,
  s: LayoutSettings,
  obstacles: Rect[] = [],
  span?: (row: number) => RowSpan,
): WallLayout {
  const { length: W, height: Hw, block } = wall;
  const L = block.length;
  const rows: RowLayout[] = [];
  let thinStrips = 0;
  let y = 0;
  let r = 0;

  while (Hw - y > EPS) {
    const y1 = Math.min(y + block.height, Hw);
    const sp = span ? span(r) : { x0: 0, x1: W, phase: r % 2 === 0 ? 0 : rowPhase(s.bondOffset, L) };
    const { x0: X0, x1: X1, phase } = sp;
    const rel = obstacles.filter((o) => o.y0 < y1 - EPS && o.y1 > y + EPS && o.x1 > X0 + EPS && o.x0 < X1 - EPS);
    const clip = (v: number) => Math.min(Math.max(v, X0), X1);

    const xs = [X0, X1, ...rel.flatMap((o) => [clip(o.x0), clip(o.x1)])]
      .sort((a, b) => a - b)
      .filter((v, i, arr) => i === 0 || v - arr[i - 1] > EPS);

    const segs: { a: number; b: number; bands: [number, number][] }[] = [];
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i];
      const b = xs[i + 1];
      const mid = (a + b) / 2;
      const bands = freeBands(
        y,
        y1,
        rel.filter((o) => o.x0 <= mid && o.x1 >= mid),
      );
      const last = segs[segs.length - 1];
      if (last && sameBands(last.bands, bands)) last.b = b;
      else segs.push({ a, b, bands });
    }

    const pieces: RowPiece[] = [];
    let bands = 0;
    for (const seg of segs) {
      for (const [fy0, fy1] of seg.bands) {
        const h = fy1 - fy0;
        if (h < MIN_STRIP) {
          if (h > EPS) thinStrips++;
          continue;
        }
        bands++;
        for (const p of gridPieces(seg.a, seg.b, phase, L, s.joint, s.minPiece)) {
          pieces.push({ x: p.x, y: fy0, length: p.length, height: h });
        }
      }
    }

    rows.push({ index: r, y, height: y1 - y, pieces, bands });
    y = y1 + s.joint;
    r++;
  }
  return { rows, thinStrips };
}
