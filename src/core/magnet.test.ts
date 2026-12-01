import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './catalog';
import { estimateProject } from './estimate';
import { halvesLabel, magnetAxisLength } from './magnet';
import type { Wall } from './types';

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
