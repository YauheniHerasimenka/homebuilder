import { describe, expect, it } from 'vitest';
import { computeFoundation, DEFAULT_FOUNDATION } from './foundation';
import { computeFormwork, computeRingFormwork, DEFAULT_FORMWORK, DEFAULT_RING_FORMWORK, mergeSides } from './formwork';
import { computeWallGeometry } from './geometry';
import type { Wall } from './types';

const mk = (id: number, ax: number, ay: number, bx: number, by: number): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: { length: 625, height: 250, thickness: 300 },
});
const box = [mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0)];
const slab = computeFoundation(box, computeWallGeometry(box), DEFAULT_FOUNDATION)!;
const noReserve = { ...DEFAULT_FORMWORK, reservePct: 0 };

describe('опалубка плиты', () => {
  it('контур склеивается в 4 стороны 9.3 и 8.3 м', () => {
    const sides = mergeSides(slab.outline);
    expect(sides).toHaveLength(4);
    expect(sides.map((x) => x.length).sort()).toEqual([8300, 8300, 9300, 9300]);
  });

  it('доска 25×150×6000: 3 ряда, 12 целых + 6 из раскроя обрезков', () => {
    const r = computeFormwork(slab, 300, noReserve)!;
    expect(r.height).toBe(350);
    expect(r.boardRows).toBe(3);
    // обрезки 3300 и 2300 попарно в одну доску
    expect(r.boards).toBe(18);
    expect(r.areaM2).toBeCloseTo(35.2 * 0.35, 6);
    // колья: 2×(14+1) + 2×(12+1) = 56; подкосы: 2×10 + 2×9 = 38
    expect(r.stakes).toBe(56);
    expect(r.braces).toBe(38);
  });

  it('фанера 2500×1250: полос по 350 из листа — 3', () => {
    const r = computeFormwork(slab, 300, { ...noReserve, material: 'sheet' })!;
    expect(r.stripsPerSheet).toBe(3);
    // по сторонам: 9300 → 3 целых + 1800; 8300 → 3 целых + 800;
    // обрезки 1800, 1800, 800, 800: 1800+800 > 2500 → 1800 | 1800 | 800+800 → 3 полосы
    expect(r.strips).toBe(12 + 3);
    expect(r.sheets).toBe(5);
    expect(r.boards).toBe(0);
  });
});

describe('опалубка армопояса', () => {
  // монолитный пояс 200 мм на коробке: длины по стенам 9300, 8000, 9000, 7700 (перевязка в углах)
  const spans = [9300, 8000, 9000, 7700].map((length) => ({ length, height: 200, thickness: 300 }));
  const noRes = { ...DEFAULT_RING_FORMWORK, reservePct: 0 };

  it('щиты с двух сторон: высота 200 + 100 заход, 2 ряда доски', () => {
    const r = computeRingFormwork(spans, noRes)!;
    expect(r.height).toBe(300);
    expect(r.boardRows).toBe(2);
    expect(r.areaM2).toBeCloseTo(2 * 34 * 0.3, 6);
    // 8 участков × 2 ряда = 16 целых; обрезки 3300,3000,2000,1700 (×4) раскраиваются в 8 досок
    expect(r.boards).toBe(24);
  });

  it('стойки с двух сторон и стяжки поверху', () => {
    const r = computeRingFormwork(spans, noRes)!;
    // стойки: 2×(15 + 13 + 14 + 12) = 108; стяжки: 15 + 13 + 14 + 12 = 54
    expect(r.posts).toBe(108);
    expect(r.ties).toBe(54);
    expect(r.tieLength).toBe(300 + 2 * (25 + 50) + 100);
  });

  it('без монолитного пояса — нет расчёта', () => {
    expect(computeRingFormwork([], noRes)).toBeNull();
  });
});
