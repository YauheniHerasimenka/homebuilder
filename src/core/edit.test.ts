import { describe, expect, it } from 'vitest';
import { keepOpenings, moveWall, stretchWall } from './edit';
import type { Opening, Wall } from './types';

const mk = (id: number, ax: number, ay: number, bx: number, by: number): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: { length: 625, height: 250, thickness: 300 },
});
// коробка 9×8 + перегородка из середины нижней стены
const box = () => [
  mk(1, 0, 0, 9000, 0),
  mk(2, 9000, 0, 9000, 8000),
  mk(3, 9000, 8000, 0, 8000),
  mk(4, 0, 8000, 0, 0),
  mk(5, 4500, 0, 4500, 3000),
];
const get = (ws: Wall[], id: number) => ws.find((w) => w.id === id)!;

describe('перемещение стены', () => {
  it('правая стена вправо на 1000 — верхняя и нижняя растягиваются', () => {
    // нормаль стены 2 (вниз по y) = (−1, 0) → d = −1000 сдвигает вправо
    const ws = moveWall(box(), 2, -1000);
    expect(get(ws, 2).a).toEqual({ x: 10000, y: 0 });
    expect(get(ws, 2).b).toEqual({ x: 10000, y: 8000 });
    expect(get(ws, 1).b).toEqual({ x: 10000, y: 0 });
    expect(get(ws, 3).a).toEqual({ x: 10000, y: 8000 });
    expect(get(ws, 4)).toEqual(box()[3]);
  });

  it('нижняя стена вниз — Т-примыкание перегородки тянется за ней', () => {
    // нормаль стены 1 = (0, 1) → d = 500 сдвигает вниз... в координатах плана y растёт вниз
    const ws = moveWall(box(), 1, -500);
    expect(get(ws, 1).a.y).toBe(-500);
    expect(get(ws, 5).a).toEqual({ x: 4500, y: -500 });
    expect(get(ws, 5).b).toEqual({ x: 4500, y: 3000 });
    expect(get(ws, 2).a.y).toBe(-500);
    expect(get(ws, 4).b.y).toBe(-500);
  });

  it('перегородку двигаем вдоль стены — её конец скользит по сквозной', () => {
    const ws = moveWall(box(), 5, -1000);
    expect(get(ws, 5).a).toEqual({ x: 5500, y: 0 });
    expect(get(ws, 1)).toEqual(box()[0]);
  });
});

describe('растягивание за конец', () => {
  it('свободный конец перегородки удлиняется', () => {
    const ws = stretchWall(box(), 5, 'b', 1000);
    expect(get(ws, 5).b).toEqual({ x: 4500, y: 4000 });
  });

  it('конец в углу: соседняя стена сдвигается целиком', () => {
    // стена 1 (0,0)→(9000,0): тянем конец b на +500 → стена 2 уезжает на x = 9500
    const ws = stretchWall(box(), 1, 'b', 500);
    expect(get(ws, 1).b).toEqual({ x: 9500, y: 0 });
    expect(get(ws, 2).a).toEqual({ x: 9500, y: 0 });
    expect(get(ws, 2).b).toEqual({ x: 9500, y: 8000 });
    expect(get(ws, 3).a).toEqual({ x: 9500, y: 8000 });
  });
});

describe('проёмы при правке', () => {
  it('начало стены уехало — окно осталось на месте', () => {
    const before = box();
    const win: Opening = { id: 1, wallId: 1, kind: 'window', offset: 2000, width: 1500, height: 1500, sill: 800 };
    // тянем начало стены 1 влево: стена 4 сдвигается на x = −1000
    const after = stretchWall(before, 1, 'a', -1000);
    expect(get(after, 1).a).toEqual({ x: -1000, y: 0 });
    const [o] = keepOpenings(before, after, [win]);
    expect(o.offset).toBe(3000);
  });
});
