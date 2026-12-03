import { describe, expect, it } from 'vitest';
import { DEFAULT_BASE_COURSE } from './baseCourse';
import { computeWallGeometry } from './geometry';
import { findRooms } from './rooms';
import { autoFloorOffset, computeScreed, DEFAULT_SCREED, floorBuildUp } from './screed';
import type { Wall } from './types';

const mk = (id: number, ax: number, ay: number, bx: number, by: number): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: { length: 625, height: 250, thickness: 300 },
});

describe('стяжка', () => {
  it('по умолчанию — под трубы Ø16: 16 + 45 = 61 мм, пирог с утеплителем 161 мм', () => {
    expect(floorBuildUp(DEFAULT_SCREED)).toBe(161);
    // гидроизоляция 2×4 + раствор 20 = 28 мм → чистый пол над низом кладки 133 мм
    expect(autoFloorOffset(DEFAULT_SCREED, DEFAULT_BASE_COURSE)).toBe(133);
  });

  it('коробка 9×8 по осям, стена 300: комната 8,7×7,7 м', () => {
    const walls = [mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0)];
    const rooms = findRooms(walls, computeWallGeometry(walls));
    const r = computeScreed(rooms, { ...DEFAULT_SCREED, reservePct: 0 })!;
    expect(r.areaM2).toBeCloseTo(66.99, 2);
    expect(r.perimeterM).toBeCloseTo(32.8, 2);
    expect(r.volumeM3).toBeCloseTo(66.99 * 0.061, 3);
    // 20 кг на м² на 10 мм → 6,1 см × 20 = 122 кг/м²
    expect(r.mixKg).toBeCloseTo(66.99 * 122, 0);
    expect(r.insulationSheets).toBe(Math.ceil((66.99 * 1.05) / 0.72));
  });

  it('выключена — нет результата и окна не поднимаются', () => {
    expect(computeScreed([], DEFAULT_SCREED)).toBeNull();
    expect(floorBuildUp({ ...DEFAULT_SCREED, enabled: false })).toBe(0);
  });
});

describe('двери на стяжке', () => {
  it('низ двери поднимается на чистый пол — под порогом появляется кладка', async () => {
    const { estimateProject } = await import('./estimate');
    const { DEFAULT_SETTINGS } = await import('./catalog');
    const walls = [mk(1, 0, 0, 6000, 0)];
    const openings = [{ id: 1, wallId: 1, kind: 'door' as const, offset: 2000, width: 1000, height: 2100, sill: 0 }];
    const base = { walls, openings, height: 3000, floorOffset: 133 };
    const low = estimateProject(base, DEFAULT_SETTINGS);
    const high = estimateProject({ ...base, doorBottom: 133 }, DEFAULT_SETTINGS);
    expect(low.openings[0].rect.y0).toBe(0);
    expect(high.openings[0].rect.y0).toBe(133);
    expect(high.openings[0].rect.y1).toBe(2233);
    const under = (e: typeof high) => e.blocks.filter((b) => b.row === 0 && b.x >= 2000 && b.x + b.length <= 3000 + 1);
    expect(under(low).length).toBe(0);
    expect(under(high).length).toBeGreaterThan(0);
  });
});

describe('двери во внутренних стенах', () => {
  it('остаются до плиты — через проём идёт стяжка', async () => {
    const { estimateProject } = await import('./estimate');
    const { DEFAULT_SETTINGS } = await import('./catalog');
    const walls = [
      mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0),
      mk(5, 4500, 0, 4500, 8000),
    ];
    const openings = [
      { id: 1, wallId: 3, kind: 'door' as const, offset: 2000, width: 1000, height: 2100, sill: 0 },
      { id: 2, wallId: 5, kind: 'door' as const, offset: 3500, width: 900, height: 2070, sill: 0 },
    ];
    const e = estimateProject({ walls, openings, height: 3000, floorOffset: 133, doorBottom: 133 }, DEFAULT_SETTINGS);
    expect(e.openings.find((o) => o.id === 1)!.rect.y0).toBe(133);
    expect(e.openings.find((o) => o.id === 2)!.rect.y0).toBe(0);
  });
});

describe('перегородки до верха армопояса', () => {
  it('перегородка выше несущих стен на армопояс', async () => {
    const { estimateProject } = await import('./estimate');
    const { DEFAULT_SETTINGS } = await import('./catalog');
    const walls: Wall[] = [
      mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0),
      { ...mk(5, 4500, 0, 4500, 8000), block: { length: 625, height: 250, thickness: 100 }, role: 'partition' },
    ];
    const e = estimateProject(
      { walls, openings: [], height: 3000, floorOffset: 0, ring: { enabled: true, kind: 'u', height: 250 } },
      DEFAULT_SETTINGS,
    );
    const top = (id: number, mat: string) =>
      Math.max(...e.blocks.filter((b) => b.wallId === id && b.material === mat).map((b) => b.y + b.height));
    const ringTop = top(1, 'u');
    expect(ringTop).toBe(3252);
    expect(top(5, 'block')).toBeCloseTo(ringTop, 0);
  });
});
