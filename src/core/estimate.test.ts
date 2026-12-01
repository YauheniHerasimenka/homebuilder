import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './catalog';
import { planCuts } from './cutting';
import { estimateProject } from './estimate';
import { computeWallGeometry, rowSpan } from './geometry';
import { rowPieceLengths } from './layout';
import { alignToRows, applyDrag } from './openings';
import type { Opening, Wall } from './types';

const block = { length: 625, height: 250, thickness: 300 };
const s = { ...DEFAULT_SETTINGS, joint: 2, bondOffset: 313, minPiece: 100 };

const wall = (id: number, ax: number, ay: number, bx: number, by: number, b = block): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: b,
});

describe('rowPieceLengths', () => {
  it('чётный ряд: целые блоки + добор в конце', () => {
    const p = rowPieceLengths(6000, 0, 625, 2, 100);
    expect(p.slice(0, 9)).toEqual(Array(9).fill(625));
    expect(p[9]).toBe(6000 - 9 * 627);
    expect(p).toHaveLength(10);
  });

  it('нечётный ряд: короткий хвост делится с соседним блоком', () => {
    const p = rowPieceLengths(6000, 313, 625, 2, 100);
    expect(p[0]).toBe(313);
    expect(p.slice(-2)).toEqual([333, 334]);
    expect(Math.min(...p)).toBeGreaterThanOrEqual(100);
  });

  it('сумма кусков и швов равна длине стены', () => {
    for (const W of [700, 1564, 3000, 6000, 12345]) {
      for (const first of [0, 313, 150]) {
        const p = rowPieceLengths(W, first, 625, 2, 100);
        const total = p.reduce((a, b) => a + b, 0) + (p.length - 1) * 2;
        expect(total).toBeCloseTo(W, 6);
      }
    }
  });
});

describe('planCuts', () => {
  it('второй кусок берётся из обрезка первого', () => {
    const plan = planCuts(
      [
        { id: 0, length: 300, height: 250 },
        { id: 1, length: 300, height: 250 },
      ],
      { length: 625, height: 250 },
      100,
    );
    expect(plan.stockUsed).toBe(1);
    expect(plan.assignments.get(1)!.fromOffcut).toBe(true);
  });
});

describe('стыки стен', () => {
  it('прямоугольник: в каждом ряду углы без накладок, ряды чередуются', () => {
    const walls = [
      wall(1, 0, 0, 9000, 0),
      wall(2, 9000, 0, 9000, 8000),
      wall(3, 9000, 8000, 0, 8000),
      wall(4, 0, 8000, 0, 0),
    ];
    const g = computeWallGeometry(walls);
    for (const w of g.values()) {
      expect(w.startKind).toBe('corner');
      expect(w.endKind).toBe('corner');
    }
    for (const row of [0, 1]) {
      const len = [...g.values()].reduce((a, w) => {
        const sp = rowSpan(w, row);
        return a + (sp.x1 - sp.x0) * w.thickness;
      }, 0);
      expect(len).toBe(9300 * 8300 - 8700 * 7700);
    }
    // стена 1: в чётных рядах проходит оба угла, в нечётных упирается в обе соседние
    const s0 = rowSpan(g.get(1)!, 0);
    const s1 = rowSpan(g.get(1)!, 1);
    expect(s0.x1 - s0.x0).toBe(9300);
    expect(s1.x1 - s1.x0).toBe(8700);
    expect(g.get(1)!.origin).toEqual({ x: -150, y: 0 });
  });

  it('перевязка в углу: блоки соседних стен в одном ряду не пересекаются, швы рядов сдвинуты', () => {
    const walls = [wall(1, 0, 0, 6000, 0), wall(2, 6000, 0, 6000, 5000)];
    const e = estimateProject({ walls, openings: [], height: 3022, floorOffset: 0 }, s);
    // прямоугольники блоков на плане
    const rect = (b: (typeof e.blocks)[number]) => {
      const gg = e.geometry.get(b.wallId)!;
      const p0 = { x: gg.origin.x + gg.dir.x * b.x, y: gg.origin.y + gg.dir.y * b.x };
      const p1 = { x: p0.x + gg.dir.x * b.length, y: p0.y + gg.dir.y * b.length };
      const h = gg.thickness / 2;
      const n = { x: -gg.dir.y * h, y: gg.dir.x * h };
      const xs = [p0.x + n.x, p0.x - n.x, p1.x + n.x, p1.x - n.x];
      const ys = [p0.y + n.y, p0.y - n.y, p1.y + n.y, p1.y - n.y];
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    for (let row = 0; row < 12; row++) {
      const a = e.blocks.filter((b) => b.row === row && b.wallId === 1).map(rect);
      const b = e.blocks.filter((b) => b.row === row && b.wallId === 2).map(rect);
      for (const p of a)
        for (const q of b) {
          const hit = p.x0 < q.x1 - 1 && q.x0 < p.x1 - 1 && p.y0 < q.y1 - 1 && q.y0 < p.y1 - 1;
          expect(hit).toBe(false);
        }
    }
    // у угла стена 1 начинается целым блоком (свободный торец — у начала, угол — в конце)
    const lastEven = e.blocks.filter((b) => b.row === 0 && b.wallId === 1).slice(-1)[0];
    const lastOdd = e.blocks.filter((b) => b.row === 1 && b.wallId === 1).slice(-1)[0];
    expect(lastEven.length).toBe(625);
    expect(lastOdd.length).toBe(625);
    expect(lastEven.x + lastEven.length - (lastOdd.x + lastOdd.length)).toBe(300);
  });

  it('перегородка в углу — без перевязки, анкеры через ряд', () => {
    const walls = [wall(1, 0, 0, 6000, 0), { ...wall(2, 6000, 0, 6000, 5000, { ...block, thickness: 100 }), role: 'partition' as const }];
    const e = estimateProject({ walls, openings: [], height: 3022, floorOffset: 0 }, s);
    expect(e.geometry.get(2)!.startKind).toBe('abut');
    expect(e.geometry.get(1)!.endKind).toBe('through');
    expect(e.totals.anchors).toBe(6);
  });

  it('Т-примыкание: торец упирается в сквозную стену', () => {
    const walls = [wall(1, 0, 0, 9000, 0), wall(2, 4500, 0, 4500, 5000, { ...block, thickness: 200 })];
    const g = computeWallGeometry(walls);
    expect(g.get(1)!.length).toBe(9000);
    expect(g.get(2)!.length).toBe(4850);
    expect(g.get(2)!.origin).toEqual({ x: 4500, y: 150 });
  });

  it('продолжение по прямой не укорачивается', () => {
    const walls = [wall(1, 0, 0, 3000, 0), wall(2, 3000, 0, 6000, 0), wall(3, 3000, 0, 3000, 4000)];
    const g = computeWallGeometry(walls);
    expect(g.get(1)!.length).toBe(3000);
    expect(g.get(2)!.length).toBe(3000);
    expect(g.get(3)!.length).toBe(3850);
  });
});

describe('estimateProject', () => {
  it('одна стена 6000×3000 из 625×250×300', () => {
    const e = estimateProject({ walls: [wall(1, 0, 0, 6000, 0)], height: 3000, openings: [], floorOffset: 0 }, s);
    expect(e.walls[0].rows).toBe(12);
    expect(e.walls[0].topRowHeight).toBe(3000 - 11 * 252);
    expect(e.blocks.filter((b) => b.row === 11).every((b) => b.kind !== 'whole')).toBe(true);
    const g = e.groups[0];
    expect(g.needed).toBe(g.whole + g.stockForCuts);
    expect(g.toBuy).toBe(Math.ceil(g.needed * 1.05));
    expect(e.warnings.some((w) => w.includes('верхний ряд'))).toBe(true);
  });

  it('высота кратная рядам — без предупреждения о подрезке', () => {
    const e = estimateProject({ walls: [wall(1, 0, 0, 6000, 0)], height: 12 * 250 + 11 * 2, openings: [], floorOffset: 0 }, s);
    expect(e.walls[0].topRowHeight).toBe(250);
    expect(e.warnings.some((w) => w.includes('верхний ряд'))).toBe(false);
  });

  it('разные блоки считаются отдельными группами, обрезки общие внутри группы', () => {
    const walls = [
      wall(1, 0, 0, 5000, 0),
      wall(2, 0, 3000, 5000, 3000),
      wall(3, 2500, 0, 2500, 3000, { ...block, thickness: 100 }),
    ];
    const e = estimateProject({ walls, height: 2522, openings: [], floorOffset: 0 }, s);
    expect(e.groups.map((g) => g.block.thickness).sort()).toEqual([100, 300]);
    const stocks = new Set(e.blocks.map((b) => b.stock));
    expect(stocks.size).toBe(e.groups.reduce((n, g) => n + g.needed, 0));
  });

  it('куски не перекрываются и лежат внутри стены', () => {
    const e = estimateProject({ walls: [wall(1, 0, 0, 4321, 0)], height: 2800, openings: [], floorOffset: 0 }, s);
    for (const row of e.walls[0].layout.rows.filter((r) => r.pieces.length)) {
      let prevEnd = -Infinity;
      for (const p of row.pieces) {
        expect(p.x).toBeGreaterThanOrEqual(prevEnd);
        prevEnd = p.x + p.length;
      }
      expect(prevEnd).toBeCloseTo(4321, 6);
    }
  });
});

describe('проёмы', () => {
  const win = (o: Partial<Opening> = {}): Opening => ({
    id: 1,
    wallId: 1,
    kind: 'window',
    offset: 2000,
    width: 1500,
    height: 1500,
    sill: 800,
    ...o,
  });
  const inside = (b: { x: number; y: number; length: number; height: number }, r: { x0: number; x1: number; y0: number; y1: number }) =>
    b.x < r.x1 - 0.5 && b.x + b.length > r.x0 + 0.5 && b.y < r.y1 - 0.5 && b.y + b.height > r.y0 + 0.5;

  it('в проёме и в зоне перемычки нет стеновых блоков, над окном — U-блоки', () => {
    const e = estimateProject({ walls: [wall(1, 0, 0, 6000, 0)], openings: [win()], height: 3000, floorOffset: 0 }, s);
    const o = e.openings[0];
    expect(o.rect).toEqual({ x0: 2000, x1: 3500, y0: 800, y1: 2300 });
    expect(o.lintel).toEqual({ x0: 1750, x1: 3750, y0: 2300, y1: 2550 });
    const wallBlocks = e.blocks.filter((b) => b.material === 'block');
    expect(wallBlocks.some((b) => inside(b, o.rect))).toBe(false);
    expect(wallBlocks.some((b) => inside(b, o.lintel!))).toBe(false);
    // перемычка 2000 мм: 500+2 · 3 + 494 → 4 куска U-блока
    const u = e.blocks.filter((b) => b.material === 'u');
    expect(u).toHaveLength(4);
    expect(e.groups.find((g) => g.material === 'u')!.label).toBe('U-блок 500×250×300');
  });

  it('объём кладки уменьшается ровно на проём', () => {
    // окно по рядам: низ на 3-м шве (756), верх по верху 9-го ряда (2266)
    const aligned = win({ sill: 756, height: 1510 });
    const base = estimateProject({ walls: [wall(1, 0, 0, 6000, 0)], openings: [], height: 3000, floorOffset: 0 }, s);
    const withWin = estimateProject({ walls: [wall(1, 0, 0, 6000, 0)], openings: [aligned], height: 3000, floorOffset: 0 }, s);
    const vol = (e: typeof base) => e.blocks.reduce((a, b) => a + b.length * b.height * b.thickness, 0);
    const opening = 1500 * 1510 * 300;
    expect(vol(base) - vol(withWin)).toBeGreaterThan(opening * 0.98);
    expect(vol(base) - vol(withWin)).toBeLessThan(opening * 1.02);
  });

  it('дверь идёт от низа кладки, высота считается от чистого пола', () => {
    const door: Opening = { id: 2, wallId: 1, kind: 'door', offset: 1000, width: 900, height: 2070, sill: 0 };
    const e = estimateProject({ walls: [wall(1, 0, 0, 6000, 0)], openings: [door], height: 3000, floorOffset: 100 }, s);
    expect(e.openings[0].rect).toEqual({ x0: 1000, x1: 1900, y0: 0, y1: 2170 });
  });

  it('чистый пол поднимает окна', () => {
    const e = estimateProject({ walls: [wall(1, 0, 0, 6000, 0)], openings: [win()], height: 3000, floorOffset: 150 }, s);
    expect(e.openings[0].rect.y0).toBe(950);
  });

  it('проём у края стены — предупреждение об опирании', () => {
    const e = estimateProject({ walls: [wall(1, 0, 0, 6000, 0)], openings: [win({ offset: 100 })], height: 3000, floorOffset: 0 }, s);
    expect(e.warnings.some((w) => w.includes('опирание'))).toBe(true);
  });
});

describe('перетаскивание проёма', () => {
  const lim = { axisLength: 6000, wallHeight: 3000, floorOffset: 0 };
  const op: Opening = { id: 1, wallId: 1, kind: 'window', offset: 2000, width: 1500, height: 1500, sill: 800 };

  it('левый край тянется, правый стоит', () => {
    const r = applyDrag(op, 'left', -300, 0, lim);
    expect(r.offset).toBe(1700);
    expect(r.offset + r.width).toBe(3500);
  });

  it('низ тянется, верх стоит', () => {
    const r = applyDrag(op, 'bottom', -200, -200, lim);
    expect(r.sill).toBe(600);
    expect(r.sill + r.height).toBe(2300);
  });

  it('перемещение не выводит проём за стену', () => {
    const r = applyDrag(op, 'move', 99999, 99999, lim);
    expect(r.offset + r.width).toBe(6000);
    expect(r.sill + r.height).toBe(3000);
  });
});

describe('прилипание к рядам', () => {
  const lim = { axisLength: 6000, wallHeight: 3000, floorOffset: 0, rowPitch: 252, joint: 2 };
  const op: Opening = { id: 1, wallId: 1, kind: 'window', offset: 2000, width: 1500, height: 1500, sill: 800 };

  it('подогнать под ряды: низ на шов, верх по верху ряда', () => {
    const r = alignToRows(op, lim);
    expect(r.sill).toBe(756);
    expect(r.sill + r.height).toBe(2266);
  });

  it('при перетаскивании низ прилипает к шву рядом', () => {
    const r = applyDrag(op, 'bottom', 0, -30, lim); // 770 → 756
    expect(r.sill).toBe(756);
    expect(r.sill + r.height).toBe(2300);
  });
});
