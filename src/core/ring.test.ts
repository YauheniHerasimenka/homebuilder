import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './catalog';
import { estimateProject } from './estimate';
import { computeRing, DEFAULT_RING } from './ring';
import type { Wall } from './types';

const s = { ...DEFAULT_SETTINGS };
const mk = (id: number, ax: number, ay: number, bx: number, by: number, t = 300): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: { length: 625, height: 250, thickness: t },
});
const ringOn = { enabled: true, kind: 'u' as const, height: 250 };

describe('армопояс', () => {
  it('U-блоки поверх кладки одной стены 6000', () => {
    const w = mk(1, 0, 0, 6000, 0);
    const e = estimateProject({ walls: [w], openings: [], height: 3022, floorOffset: 0, ring: ringOn }, s);
    expect(e.rings).toHaveLength(1);
    expect(e.rings[0].rect).toEqual({ x0: 0, x1: 6000, y0: 3024, y1: 3274 });
    // 11 целых по 500 + добор 478
    const u = e.blocks.filter((b) => b.material === 'u');
    expect(u).toHaveLength(12);
    expect(e.totals.maxRows).toBe(13);

    const r = computeRing(e, [w], DEFAULT_RING)!;
    expect(r.concreteM3).toBeCloseTo(6 * 0.15 * 0.18, 6);
    const lon = r.items.find((i) => i.name === 'Продольные')!;
    expect(lon.count).toBe(4);
    expect(lon.totalM).toBeCloseTo(4 * 5.94, 6);
    const st = r.items.find((i) => i.name === 'Хомуты')!;
    expect(st.count).toBe(Math.floor(5900 / 300) + 1);
  });

  const box = [mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0)];

  it('внутренняя стена той же толщины — по умолчанию перегородка, без армопояса', () => {
    const walls = [...box, mk(5, 4500, 0, 4500, 8000)];
    const e = estimateProject({ walls, openings: [], height: 3022, floorOffset: 0, ring: ringOn }, s);
    expect(e.walls.find((w) => w.wallId === 5)!.role).toBe('partition');
    expect(e.walls.filter((w) => w.role === 'exterior')).toHaveLength(4);
    expect(e.rings.map((r) => r.wallId).sort()).toEqual([1, 2, 3, 4]);
  });

  it('внутренняя несущая — с армопоясом', () => {
    const walls = [...box, { ...mk(5, 4500, 0, 4500, 8000), role: 'bearing' as const }];
    const e = estimateProject({ walls, openings: [], height: 3022, floorOffset: 0, ring: ringOn }, s);
    expect(e.rings.map((r) => r.wallId)).toContain(5);
  });

  it('монолит: бетон на всю толщину и опалубка с двух сторон, в углах нахлёст', () => {
    const ring = { ...ringOn, kind: 'monolith' as const, height: 200 };
    const e = estimateProject({ walls: box, openings: [], height: 3022, floorOffset: 0, ring }, s);
    expect(e.blocks.some((b) => b.material === 'u')).toBe(false);
    const r = computeRing(e, box, { ...DEFAULT_RING, kind: 'monolith', height: 200 })!;
    // длина по кладке: 9300 + 8000 + 9000 + 7700 = 34000
    expect(r.lengthM).toBeCloseTo(34, 6);
    expect(r.concreteM3).toBeCloseTo(34 * 0.3 * 0.2, 6);
    expect(r.formworkM2).toBeCloseTo(2 * 34 * 0.2, 6);
    // каждая стена: 2 конца в углах → +2·480 на пруток
    const lon = r.items.find((i) => i.name === 'Продольные')!;
    expect(lon.totalM).toBeCloseTo(4 * (34 - 4 * 0.06 + 4 * 2 * 0.48), 6);
  });
});
