import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './catalog';
import { estimateProject } from './estimate';
import { halvesLabel, magnetAxisLength } from './magnet';
import type { Opening, Wall } from './types';

const b = { length: 625, thickness: 300, joint: 2 };

describe('магнит', () => {
  it('длина по оси = наружный размер (кратный ½ блока) − толщина', () => {
    // 19 половин: 9 целых + половинка = 9·627 + 312.5 → наружный 5955, по оси 5655
    const r = magnetAxisLength(5600, b);
    expect(r.halves).toBe(19);
    expect(r.length).toBe(5655);
    // 20 половин → 10 целых: 20·313.5 − 2 − 300 = 5968
    expect(magnetAxisLength(5900, b)).toEqual({ length: 5968, halves: 20 });
  });

  it('подписи', () => {
    expect(halvesLabel(19)).toBe('9½ бл.');
    expect(halvesLabel(20)).toBe('10 бл.');
    expect(halvesLabel(1)).toBe('½ бл.');
  });

  it('коробка по магниту: в рядах, где стена проходит углы, только целые и половинки', () => {
    const X = magnetAxisLength(9000, b).length;
    const Y = magnetAxisLength(8000, b).length;
    const mk = (id: number, ax: number, ay: number, bx: number, by: number): Wall => ({
      id,
      a: { x: ax, y: ay },
      b: { x: bx, y: by },
      block: { length: 625, height: 250, thickness: 300 },
    });
    const walls = [mk(1, 0, 0, X, 0), mk(2, X, 0, X, Y), mk(3, X, Y, 0, Y), mk(4, 0, Y, 0, 0)];
    const e = estimateProject({ walls, openings: [], height: 3022, floorOffset: 0 }, DEFAULT_SETTINGS);
    // стена 1 проходит оба угла в чётных рядах
    const row0 = e.blocks.filter((x) => x.wallId === 1 && x.row === 0).map((x) => Math.round(x.length));
    expect(row0.every((l) => l === 625 || Math.abs(l - 312) <= 1)).toBe(true);
  });
});

describe('магнит для проёмов', () => {
  it('края окна по половинкам блока — в ряду с окном только целые и половинки', async () => {
    const { computeWallGeometry } = await import('./geometry');
    const { applyDrag, halfGridFor } = await import('./openings');
    const X = magnetAxisLength(9000, b).length;
    const Y = magnetAxisLength(8000, b).length;
    const mk = (id: number, ax: number, ay: number, bx: number, by: number): Wall => ({
      id,
      a: { x: ax, y: ay },
      b: { x: bx, y: by },
      block: { length: 625, height: 250, thickness: 300 },
    });
    const walls = [mk(1, 0, 0, X, 0), mk(2, X, 0, X, Y), mk(3, X, Y, 0, Y), mk(4, 0, Y, 0, 0)];
    const g = computeWallGeometry(walls).get(1)!;
    const lim = { axisLength: X, wallHeight: 3000, floorOffset: 0, halfGrid: halfGridFor(g, 625, 2) };
    let op: Opening = { id: 1, wallId: 1, kind: 'window', offset: 2000, width: 1500, height: 1500, sill: 800 };
    op = applyDrag(op, 'move', 37, 0, lim);
    op = applyDrag(op, 'right', 41, 0, lim);
    op = applyDrag(op, 'left', -23, 0, lim);
    const e = estimateProject({ walls, openings: [op], height: 3022, floorOffset: 0 }, DEFAULT_SETTINGS);
    // ряд 4 (y ≈ 1008..1258) пересекает окно; ряд 0 проходит углы стены 1
    const row = e.blocks.filter((x) => x.wallId === 1 && x.row === 4 && x.material === 'block').map((x) => Math.round(x.length));
    expect(row.length).toBeGreaterThan(0);
    expect(row.every((l) => l === 625 || Math.abs(l - 312) <= 2)).toBe(true);
  });
});
