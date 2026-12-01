import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './catalog';
import { estimateProject } from './estimate';
import { DEFAULT_MASONRY_REBAR, computeMasonryRebar } from './masonryRebar';
import type { Opening, Wall } from './types';

const s = { ...DEFAULT_SETTINGS };
const wall = (thickness: number): Wall => ({
  id: 1,
  a: { x: 0, y: 0 },
  b: { x: 6000, y: 0 },
  block: { length: 625, height: 250, thickness },
});
// 12 рядов ровно: 12·250 + 11·2
const H = 3022;

describe('армирование кладки', () => {
  it('стена 300: ряды 1, 5, 9 по 2 прутка, верхний ряд не армируется', () => {
    const w = wall(300);
    const e = estimateProject({ walls: [w], openings: [], height: H, floorOffset: 0 }, s);
    const r = computeMasonryRebar(e, [w], 2, DEFAULT_MASONRY_REBAR)!;
    expect(r.reinforcedRows).toEqual([0, 4, 8]);
    const rows = r.items.find((i) => i.name.startsWith('Ряды'))!;
    expect(rows.count).toBe(6);
    expect(rows.totalM).toBeCloseTo(6 * 6, 6);
    expect(r.grooveM).toBeCloseTo(36, 6);
  });

  it('перегородка 150 — один пруток в ряду', () => {
    const w = wall(150);
    const e = estimateProject({ walls: [w], openings: [], height: H, floorOffset: 0 }, s);
    const r = computeMasonryRebar(e, [w], 2, DEFAULT_MASONRY_REBAR)!;
    expect(r.items[0].count).toBe(3);
  });

  it('окно: подоконный ряд с заходом 500 и перемычка из двух прутков Ø12', () => {
    const w = wall(300);
    // низ окна на шве над 3-м рядом (756) — подоконный ряд индекс 2 (не совпадает с 0/4/8)
    const win: Opening = { id: 1, wallId: 1, kind: 'window', offset: 2000, width: 1500, height: 1510, sill: 756 };
    const e = estimateProject({ walls: [w], openings: [win], height: H, floorOffset: 0 }, s);
    const r = computeMasonryRebar(e, [w], 2, DEFAULT_MASONRY_REBAR)!;
    const under = r.items.find((i) => i.name === 'Под окнами')!;
    expect(under.count).toBe(2);
    expect(under.totalM).toBeCloseTo(2 * (1500 + 2 * 500) / 1000, 6);
    const lintel = r.items.find((i) => i.name.startsWith('Перемычки'))!;
    expect(lintel.count).toBe(2);
    expect(lintel.diameter).toBe(12);
    // перемычка 2000 − 2·30
    expect(lintel.totalM).toBeCloseTo(2 * 1.94, 6);
    // полость (300−150) × (250−70) × 2000
    expect(r.lintelConcreteM3).toBeCloseTo(0.15 * 0.18 * 2, 6);
  });

  it('ряд, перебитый дверью, армируется только по кладке', () => {
    const w = wall(300);
    const door: Opening = { id: 2, wallId: 1, kind: 'door', offset: 1000, width: 1000, height: 2100, sill: 0 };
    const e = estimateProject({ walls: [w], openings: [door], height: H, floorOffset: 0 }, s);
    const r = computeMasonryRebar(e, [w], 2, DEFAULT_MASONRY_REBAR)!;
    // ряды 0,4: прерваны дверью → 5000 мм; ряд 8 (верх 2266) выше двери (2100), но в зоне перемычки (2100…2350) — тоже прерван
    const rows = r.items.find((i) => i.name.startsWith('Ряды'))!;
    expect(rows.totalM).toBeLessThan(36);
  });
});
