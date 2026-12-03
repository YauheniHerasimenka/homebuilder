import { describe, expect, it } from 'vitest';
import { computeWallGeometry } from './geometry';
import { computeMauerlat, DEFAULT_MAUERLAT, insetBand } from './mauerlat';
import type { Wall } from './types';

const mk = (id: number, ax: number, ay: number, bx: number, by: number): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: { length: 625, height: 250, thickness: 300 },
});
const box = [mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0)];

describe('мауэрлат', () => {
  it('полоса по периметру: длина по оси = наружный периметр − 8·(отступ + ½ ширины)', () => {
    const band = insetBand([{ x0: 0, y0: 0, x1: 9300, y1: 8300 }], 50, 150);
    const area = band.reduce((a, r) => a + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
    expect(area / 150).toBeCloseTo(35200 - 8 * 125, 6);
  });

  it('брус 150×150 на коробке 9×8 по осям', () => {
    const r = computeMauerlat(box, computeWallGeometry(box), DEFAULT_MAUERLAT)!;
    expect(r.lengthM).toBeCloseTo(34.2, 6);
    expect(r.corners).toBe(4);
    // шпильки через 1 м + по одной у угла
    expect(r.studs).toBe(35 + 4);
    expect(r.pieces).toBeGreaterThanOrEqual(7);
    expect(r.studLength).toBe(400);
  });

  it('3 доски 50×150: каждый слой на всю длину', () => {
    const r = computeMauerlat(box, computeWallGeometry(box), { ...DEFAULT_MAUERLAT, kind: 'boards', reservePct: 0 })!;
    expect(r.height).toBe(150);
    expect(r.pieces).toBe(Math.ceil((34200 * 3) / 6000));
    expect(r.fasteners).toBeGreaterThan(0);
  });

  it('незамкнутый контур — нет мауэрлата', () => {
    expect(computeMauerlat(box.slice(0, 3), computeWallGeometry(box.slice(0, 3)), DEFAULT_MAUERLAT)).toBeNull();
  });
});
