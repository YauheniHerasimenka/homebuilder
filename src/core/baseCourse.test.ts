import { describe, expect, it } from 'vitest';
import { computeBaseCourse, DEFAULT_BASE_COURSE } from './baseCourse';
import { DEFAULT_SETTINGS } from './catalog';
import { estimateProject } from './estimate';
import type { Opening, Wall } from './types';

const mk = (id: number, ax: number, ay: number, bx: number, by: number, t = 300): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: { length: 625, height: 250, thickness: t },
});
const box = [mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0)];

describe('гидроизоляция и первый ряд', () => {
  it('коробка 9×8: полосы 400 мм по 34 м в 2 слоя, по 2 полосы из рулона 1×10', () => {
    const e = estimateProject({ walls: box, openings: [], height: 3022, floorOffset: 0 }, DEFAULT_SETTINGS);
    const r = computeBaseCourse(e, box, DEFAULT_BASE_COURSE)!;
    expect(r.strips).toHaveLength(1);
    expect(r.strips[0].width).toBe(400);
    expect(r.strips[0].lengthM).toBeCloseTo(34, 6);
    expect(r.strips[0].stripsPerRoll).toBe(2);
    // 34 м × 2 слоя × 1.1 = 74.8 м полосы → по 20 м с рулона → 4 рулона
    expect(r.rolls).toBe(4);
    expect(r.waterproofAreaM2).toBeCloseTo(34 * 0.4 * 2 * 1.1, 6);
    // раствор: 34 м × 0.3 × 0.02 = 0.204 м³ (+10%)
    expect(r.mortarM3).toBeCloseTo(0.204 * 1.1, 2);
    expect(r.height).toBe(28);
  });

  it('под дверью гидроизоляция есть, раствора нет', () => {
    const w = mk(1, 0, 0, 6000, 0);
    const door: Opening = { id: 1, wallId: 1, kind: 'door', offset: 1000, width: 1000, height: 2100, sill: 0 };
    const e = estimateProject({ walls: [w], openings: [door], height: 3022, floorOffset: 0 }, DEFAULT_SETTINGS);
    const r = computeBaseCourse(e, [w], DEFAULT_BASE_COURSE)!;
    expect(r.strips[0].lengthM).toBeCloseTo(6, 6);
    expect(r.mortarM3).toBeCloseTo(5 * 0.3 * 0.02 * 1.1, 3);
  });
});
