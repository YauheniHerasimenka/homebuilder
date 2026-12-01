import { describe, expect, it } from 'vitest';
import { computeWallGeometry } from './geometry';
import { findRooms } from './rooms';
import { outsideSides } from './wallRoles';
import type { Wall } from './types';

const mk = (id: number, ax: number, ay: number, bx: number, by: number, t = 300): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: { length: 625, height: 250, thickness: t },
});
const box = [mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0)];
const rooms = (walls: Wall[]) => findRooms(walls, computeWallGeometry(walls));

describe('комнаты', () => {
  it('коробка 9×8 по осям, стены 300 — одна комната 8.7×7.7', () => {
    const r = rooms(box);
    expect(r).toHaveLength(1);
    expect(r[0].areaM2).toBeCloseTo(8.7 * 7.7, 6);
    expect(r[0].label.x).toBeCloseTo(4500, 6);
  });

  it('перегородка 100 делит на две комнаты по 4.3×7.7', () => {
    const r = rooms([...box, { ...mk(5, 4500, 0, 4500, 8000, 100), role: 'partition' }]);
    expect(r).toHaveLength(2);
    for (const x of r) expect(x.areaM2).toBeCloseTo(4.3 * 7.7, 6);
  });

  it('незамкнутые стены — комнат нет', () => {
    expect(rooms([mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000)])).toHaveLength(0);
  });

  it('Г-образная комната: подпись внутри', () => {
    const L = [
      mk(1, 0, 0, 10000, 0),
      mk(2, 10000, 0, 10000, 5000),
      mk(3, 10000, 5000, 5000, 5000),
      mk(4, 5000, 5000, 5000, 9000),
      mk(5, 5000, 9000, 0, 9000),
      mk(6, 0, 9000, 0, 0),
    ];
    const r = rooms(L);
    expect(r).toHaveLength(1);
    // внутри: 9700×8700 минус вырез 5000×4000
    expect(r[0].areaM2).toBeCloseTo(9.7 * 8.7 - 5 * 4, 6);
    const p = r[0].label;
    expect(r[0].rects.some((q) => p.x > q.x0 && p.x < q.x1 && p.y > q.y0 && p.y < q.y1)).toBe(true);
  });
});

describe('внутренние размеры комнат', () => {
  it('коробка 9×8, стены 300: грани 8700 и 7700, нормали смотрят внутрь', () => {
    const [r] = rooms(box);
    expect(r.sides).toHaveLength(4);
    expect(r.sides.map((s) => s.length).sort()).toEqual([7700, 7700, 8700, 8700]);
    for (const s of r.sides) {
      const mid = { x: (s.a.x + s.b.x) / 2 + s.inward.x * 100, y: (s.a.y + s.b.y) / 2 + s.inward.y * 100 };
      expect(mid.x > 150 && mid.x < 8850 && mid.y > 150 && mid.y < 7850).toBe(true);
    }
  });
});

describe('сторона улицы у стен', () => {
  it('наружные стены — наружу, перегородка — 0', () => {
    const walls = [...box, { ...mk(5, 4500, 0, 4500, 8000, 100), role: 'partition' as const }];
    const g = computeWallGeometry(walls);
    const s = outsideSides(walls, g);
    // стена 1 (0,0)→(9000,0): нормаль (0, 1) смотрит внутрь (y растёт к дому) → улица с −1
    expect(s.get(1)).toBe(-1);
    // стена 3 (9000,8000)→(0,8000): нормаль (0, −1) смотрит внутрь → −1
    expect(s.get(3)).toBe(-1);
    expect(s.get(5)).toBe(0);
  });
});
