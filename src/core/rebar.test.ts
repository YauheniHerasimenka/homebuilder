import { describe, expect, it } from 'vitest';
import { computeRebar, DEFAULT_REBAR, kgPerM, lineSegments, packBars, splitBar } from './rebar';

describe('арматура: базовые функции', () => {
  it('масса Ø12 ≈ 0.888 кг/м, Ø10 ≈ 0.617', () => {
    expect(kgPerM(12)).toBeCloseTo(0.888, 3);
    expect(kgPerM(10)).toBeCloseTo(0.617, 3);
  });

  it('стержень длиннее прутка стыкуется внахлёст', () => {
    expect(splitBar(9000, 11700, 480)).toEqual({ full: 0, last: 9000, total: 9000 });
    // 14920 = 11700 + (3700 − 480)
    expect(splitBar(14920, 11700, 480)).toEqual({ full: 1, last: 3700, total: 15400 });
  });

  it('раскрой: 5 м + 6 м из одного прутка, 6 + 6 — из двух', () => {
    expect(packBars([5000, 6000], 11700)).toBe(1);
    expect(packBars([6000, 6000], 11700)).toBe(2);
  });

  it('линия через Г-образную плиту', () => {
    const L = [
      { x0: 0, x1: 10000, y0: 0, y1: 5000 },
      { x0: 0, x1: 5000, y0: 5000, y1: 9000 },
    ];
    expect(lineSegments(L, 'x', 2000)).toEqual([[0, 10000]]);
    expect(lineSegments(L, 'x', 7000)).toEqual([[0, 5000]]);
    expect(lineSegments(L, 'y', 7000)).toEqual([[0, 5000]]);
    expect(lineSegments(L, 'y', 1000)).toEqual([[0, 9000]]);
  });
});

describe('арматура плиты 9300×8300×300', () => {
  const slab = [{ x0: -150, x1: 9150, y0: -150, y1: 8150 }];
  const r = computeRebar(slab, 2 * (9.3 + 8.3), 300, -150, DEFAULT_REBAR)!;

  it('две сетки Ø12 шаг 200', () => {
    // вдоль X: ceil(8220/200)+1 = 43 стержня по 9220; вдоль Y: ceil(9220/200)+1 = 48 по 8220
    const mesh = 43 * 9.22 + 48 * 8.22;
    expect(r.items[0].count).toBe(91);
    expect(r.items[0].totalM).toBeCloseTo(mesh, 6);
    expect(r.items[1].totalM).toBeCloseTo(mesh, 6);
  });

  it('П-образные по периметру и фиксаторы', () => {
    const u = r.items.find((i) => i.name.startsWith('П'))!;
    expect(u.count).toBe(Math.ceil(35200 / 200));
    const sup = r.items.find((i) => i.name.startsWith('Фикс'))!;
    expect(sup.count).toBe(Math.ceil(9.3 * 8.3));
    expect(sup.diameter).toBe(10);
  });

  it('итоги по диаметрам сходятся с позициями', () => {
    const sum = r.items.reduce((a, i) => a + i.kg, 0);
    expect(r.totalKg).toBeCloseTo(sum, 6);
    const d12 = r.byDiameter.find((x) => x.diameter === 12)!;
    // прутков не меньше, чем метров / 11.7
    expect(d12.stockBars).toBeGreaterThanOrEqual(Math.ceil(d12.totalM / 11.7));
  });
});
