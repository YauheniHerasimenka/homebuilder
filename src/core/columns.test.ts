import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './catalog';
import { computeColumns, DEFAULT_COLUMNS } from './columns';
import { estimateProject } from './estimate';
import { computeWallGeometry } from './geometry';
import type { Column, Wall } from './types';

const mk = (id: number, ax: number, ay: number, bx: number, by: number): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: { length: 625, height: 250, thickness: 300 },
});
const box = [mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0)];

describe('колонны', () => {
  it('колонна в стене вырезает кладку по всей высоте', () => {
    const col: Column = { id: 1, x: 4500, y: 0, w: 300, d: 300, height: null };
    const base = { walls: box, openings: [], height: 3000, floorOffset: 0 };
    const without = estimateProject(base, DEFAULT_SETTINGS);
    const withCol = estimateProject({ ...base, columns: [col] }, DEFAULT_SETTINGS);
    const vol = (e: typeof without) => e.blocks.filter((b) => b.wallId === 1).reduce((a, b) => a + b.length * b.height, 0);
    // убрано примерно 300 × 3000 (с точностью до швов)
    expect(vol(without) - vol(withCol)).toBeGreaterThan(300 * 2900);
    expect(vol(without) - vol(withCol)).toBeLessThan(300 * 3000 + 1);
    // в зоне колонны блоков нет
    const g = computeWallGeometry(box).get(1)!;
    const x0 = g.extStart + 4500 - 150;
    const inside = withCol.blocks.filter((b) => b.wallId === 1 && b.x < x0 + 300 - 1 && b.x + b.length > x0 + 1);
    expect(inside.length).toBe(0);
  });

  it('бетон, арматура и опалубка', () => {
    const cols: Column[] = [
      { id: 1, x: 4500, y: 0, w: 300, d: 300, height: null },
      { id: 2, x: 4500, y: 10000, w: 300, d: 300, height: 2500 },
    ];
    const r = computeColumns(cols, box, computeWallGeometry(box), 3000, DEFAULT_COLUMNS, 11700)!;
    expect(r.items[0].wallId).toBe(1);
    expect(r.items[1].wallId).toBeNull();
    expect(r.concreteM3).toBeCloseTo(0.09 * 3 + 0.09 * 2.5, 6);
    // в стене — две стороны, отдельно — четыре
    expect(r.items[0].formworkM2).toBeCloseTo(2 * 0.3 * 3, 6);
    expect(r.items[1].formworkM2).toBeCloseTo(4 * 0.3 * 2.5, 6);
    // продольная: 4 × (3000 + 2·480) + 4 × (2500 + 2·480)
    const d12 = r.byDiameter.find((d) => d.diameter === 12)!;
    expect(d12.totalM).toBeCloseTo((4 * 3960 + 4 * 3460) / 1000, 6);
    expect(r.items[0].stirrups).toBe(16);
  });
});
