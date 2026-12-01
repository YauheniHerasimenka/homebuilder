import { describe, expect, it } from 'vitest';
import { computeFoundation, DEFAULT_FOUNDATION } from './foundation';
import { computeWallGeometry } from './geometry';
import type { Wall } from './types';

const block = { length: 625, height: 250, thickness: 300 };
const wall = (id: number, ax: number, ay: number, bx: number, by: number): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block,
});
const run = (walls: Wall[], fs = DEFAULT_FOUNDATION) => computeFoundation(walls, computeWallGeometry(walls), fs)!;

describe('плита', () => {
  const box = [wall(1, 0, 0, 9000, 0), wall(2, 9000, 0, 9000, 8000), wall(3, 9000, 8000, 0, 8000), wall(4, 0, 8000, 0, 0)];

  it('по умолчанию: плита ровно по наружным граням кладки, без подушки', () => {
    const f = run(box);
    expect(f.areaM2).toBeCloseTo(9.3 * 8.3, 6);
    expect(f.cushion).toHaveLength(0);
    expect(f.cushionM3).toBe(0);
    expect(f.excavationM3).toBeCloseTo(9.3 * 8.3 * 0.15, 6);
  });

  it('коробка 9×8 м по осям: выступ 100 и подушка', () => {
    const f = run(box, { ...DEFAULT_FOUNDATION, overhang: 100, cushionEnabled: true });
    expect(f.closed).toBe(true);
    // наружные грани 9300×8300, + 2×100 → 9500×8500
    expect(f.areaM2).toBeCloseTo(9.5 * 8.5, 6);
    expect(f.concreteM3).toBeCloseTo(9.5 * 8.5 * 0.3, 6);
    expect(f.perimeterM).toBeCloseTo(2 * (9.5 + 8.5), 6);
    expect(f.top).toBe(150);
    // подушка шире на 300 → 10.1×9.1, 300 мм
    expect(f.cushionM3).toBeCloseTo(10.1 * 9.1 * 0.3, 6);
    // выемка: 150 (заглубление) + 300 (подушка)
    expect(f.excavationM3).toBeCloseTo(10.1 * 9.1 * 0.45, 6);
  });

  it('внутренняя стена не меняет площадь плиты', () => {
    const f = run([...box, wall(5, 4500, 0, 4500, 8000)]);
    expect(f.areaM2).toBeCloseTo(9.3 * 8.3, 6);
  });

  it('Г-образный дом: вырез угла не заливается', () => {
    const L = [
      wall(1, 0, 0, 10000, 0),
      wall(2, 10000, 0, 10000, 5000),
      wall(3, 10000, 5000, 5000, 5000),
      wall(4, 5000, 5000, 5000, 9000),
      wall(5, 5000, 9000, 0, 9000),
      wall(6, 0, 9000, 0, 0),
    ];
    const f = run(L, { ...DEFAULT_FOUNDATION, overhang: 0 });
    // по наружным граням: 10300×9300 минус вырез 5000×4000 (от 5150 до 10150, от 5150 до 9150)
    expect(f.areaM2).toBeCloseTo(10.3 * 9.3 - 5 * 4, 6);
  });

  it('незамкнутые стены — плита только под стенами и предупреждение', () => {
    const f = run([wall(1, 0, 0, 6000, 0)], { ...DEFAULT_FOUNDATION, overhang: 0 });
    expect(f.closed).toBe(false);
    expect(f.areaM2).toBeCloseTo(6 * 0.3, 6);
    expect(f.warnings.length).toBeGreaterThan(0);
  });
});

describe('дополнительная плита (терраса)', () => {
  const box = [wall(1, 0, 0, 9000, 0), wall(2, 9000, 0, 9000, 8000), wall(3, 9000, 8000, 0, 8000), wall(4, 0, 8000, 0, 0)];

  it('терраса вплотную к дому добавляется к площади и периметру', () => {
    // дом по наружным граням: −150…9150 × −150…8150; терраса 4000×3000 справа
    const terrace = { x0: 9150, y0: 0, x1: 13150, y1: 3000 };
    const f = computeFoundation(box, computeWallGeometry(box), DEFAULT_FOUNDATION, [terrace])!;
    expect(f.areaM2).toBeCloseTo(9.3 * 8.3 + 4 * 3, 6);
    expect(f.perimeterM).toBeCloseTo(2 * (9.3 + 8.3) + 2 * 4, 6);
  });

  it('перекрытие с домом не считается дважды', () => {
    const over = { x0: 8000, y0: 0, x1: 12150, y1: 3000 };
    const f = computeFoundation(box, computeWallGeometry(box), DEFAULT_FOUNDATION, [over])!;
    expect(f.areaM2).toBeCloseTo(9.3 * 8.3 + 3 * 3, 6);
  });

  it('плита без стен — только нарисованный участок', () => {
    const f = computeFoundation([], new Map(), DEFAULT_FOUNDATION, [{ x0: 0, y0: 0, x1: 5000, y1: 4000 }])!;
    expect(f.areaM2).toBeCloseTo(20, 6);
    expect(f.warnings).toHaveLength(0);
  });
});
