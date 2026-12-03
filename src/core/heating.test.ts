import { describe, expect, it } from 'vitest';
import { computeWallGeometry } from './geometry';
import { computeHeating, DEFAULT_HEATING, mergeRects } from './heating';
import { findRooms } from './rooms';
import type { Wall } from './types';

const mk = (id: number, ax: number, ay: number, bx: number, by: number): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: { length: 625, height: 250, thickness: 300 },
});

describe('тёплый пол', () => {
  it('комната 4,2×7,7 м, шаг 150: примерно 6,7 м трубы на м², петли ≤ 80 м', () => {
    const walls = [mk(1, 0, 0, 4500, 0), mk(2, 4500, 0, 4500, 8000), mk(3, 4500, 8000, 0, 8000), mk(4, 0, 8000, 0, 0)];
    const rooms = findRooms(walls, computeWallGeometry(walls));
    const h = computeHeating(rooms, DEFAULT_HEATING, null)!;
    expect(h.loops.length).toBeGreaterThanOrEqual(3);
    expect(h.loops.every((l) => l.totalM <= 80)).toBe(true);
    const inRoom = h.loops.reduce((a, l) => a + l.inRoomM, 0);
    // 32,3 м² / 0,15 ≈ 215 м — с отступами от стен меньше
    expect(inRoom).toBeGreaterThan(170);
    expect(inRoom).toBeLessThan(230);
    // каждая петля целиком в бухте
    expect(h.coilLoads.every((c) => c <= 200)).toBe(true);
    expect(h.euroconus).toBe(h.outputs * 2);
  });

  it('коллектор на плане: подводка считается от него', () => {
    const walls = [mk(1, 0, 0, 3000, 0), mk(2, 3000, 0, 3000, 3000), mk(3, 3000, 3000, 0, 3000), mk(4, 0, 3000, 0, 0)];
    const rooms = findRooms(walls, computeWallGeometry(walls));
    const near = computeHeating(rooms, DEFAULT_HEATING, { x: 300, y: 300 })!;
    const far = computeHeating(rooms, DEFAULT_HEATING, { x: 20000, y: 300 })!;
    expect(near.loops[0].leadM).toBeLessThan(far.loops[0].leadM);
  });

  it('склейка прямоугольников комнаты по вертикали', () => {
    const r = mergeRects([
      { x0: 0, y0: 0, x1: 100, y1: 50 },
      { x0: 0, y0: 50, x1: 100, y1: 120 },
    ]);
    expect(r).toEqual([{ x0: 0, y0: 0, x1: 100, y1: 120 }]);
  });
});

describe('подводки через двери', () => {
  it('из соседней комнаты подводка идёт через дверной проём', () => {
    const walls = [
      mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0),
      { ...mk(5, 4500, 0, 4500, 8000), block: { length: 625, height: 250, thickness: 100 }, role: 'partition' as const },
    ];
    const rooms = findRooms(walls, computeWallGeometry(walls));
    // дверь в перегородке на y = 4000
    const doors = [{ a: { x: 4350, y: 4000 }, b: { x: 4650, y: 4000 } }];
    const left = rooms.find((r) => r.label.x < 4500)!;
    const right = rooms.find((r) => r.label.x > 4500)!;
    // коллектор в левой комнате; греем только правую
    const h = computeHeating([right], DEFAULT_HEATING, { x: 1000, y: 7500 }, doors, rooms)!;
    const supply = h.loops[0].leads[0];
    // подача проходит через проём: есть точки по обе стороны двери на её высоте
    const at = (x: number) => supply.some((p) => Math.abs(p.x - x) < 1 && Math.abs(p.y - 4000) < 1);
    expect(at(4350) && at(4650)).toBe(true);
    const crossesWall = supply.some((p, i) => {
      if (!i) return false;
      const q = supply[i - 1];
      const x0 = Math.min(p.x, q.x);
      const x1 = Math.max(p.x, q.x);
      return x0 < 4500 && x1 > 4500 && Math.abs(p.y - 4000) > 450;
    });
    expect(crossesWall).toBe(false);
    expect(left).toBeTruthy();
  });
});
