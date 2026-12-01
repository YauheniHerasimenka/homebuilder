import { axisLength, orientation, samePoint } from './geometry';
import type { Opening, Point, Wall } from './types';

/** Правки плана мышью: перемещение стены и растягивание за конец с сохранением связей. */

const unit = (w: Wall): Point => {
  const len = axisLength(w) || 1;
  return { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len };
};
const normal = (w: Wall): Point => {
  const d = unit(w);
  return { x: -d.y, y: d.x };
};
const dot = (p: Point, q: Point) => p.x * q.x + p.y * q.y;
const add = (p: Point, d: Point): Point => ({ x: p.x + d.x, y: p.y + d.y });
const parallel = (a: Wall, b: Wall) => Math.abs(dot(unit(a), normal(b))) < 1e-6;

/** Точка лежит на оси стены строго между концами. */
function onInterior(p: Point, w: Wall) {
  const d = unit(w);
  const rel = { x: p.x - w.a.x, y: p.y - w.a.y };
  const t = dot(rel, d);
  const off = Math.abs(rel.x * d.y - rel.y * d.x);
  return off < 0.5 && t > 0.5 && t < axisLength(w) - 0.5;
}

/** Стена и её продолжения по прямой (соединённые концами). */
function collinearChain(walls: Wall[], id: number): Set<number> {
  const byId = new Map(walls.map((w) => [w.id, w]));
  const chain = new Set([id]);
  const stack = [id];
  while (stack.length) {
    const w = byId.get(stack.pop()!)!;
    for (const x of walls) {
      if (chain.has(x.id) || !parallel(w, x)) continue;
      const touches = [w.a, w.b].some((p) => samePoint(p, x.a) || samePoint(p, x.b));
      const sameLine = Math.abs(dot({ x: x.a.x - w.a.x, y: x.a.y - w.a.y }, normal(w))) < 0.5;
      if (touches && sameLine) {
        chain.add(x.id);
        stack.push(x.id);
      }
    }
  }
  return chain;
}

/**
 * Сдвинуть стену (и её продолжения по прямой) на d мм поперёк — по нормали (−dir.y, dir.x).
 * Стены, примыкающие концами к сдвигаемой (углы, Т-примыкания), растягиваются вслед.
 */
export function moveWall(walls: Wall[], id: number, d: number): Wall[] {
  const w = walls.find((x) => x.id === id);
  if (!w || Math.abs(d) < 1e-9) return walls;
  const n = normal(w);
  const delta = { x: n.x * d, y: n.y * d };
  const chain = collinearChain(walls, id);
  const chainWalls = walls.filter((x) => chain.has(x.id));
  const touchesChain = (p: Point) =>
    chainWalls.some((c) => samePoint(p, c.a) || samePoint(p, c.b) || onInterior(p, c));

  return walls.map((x) => {
    if (chain.has(x.id)) return { ...x, a: add(x.a, delta), b: add(x.b, delta) };
    const a = touchesChain(x.a) ? add(x.a, delta) : x.a;
    const b = touchesChain(x.b) ? add(x.b, delta) : x.b;
    return a === x.a && b === x.b ? x : { ...x, a, b };
  });
}

/**
 * Растянуть стену за конец end на d мм вдоль её направления (a → b).
 * Если в этом углу есть поперечная стена — она сдвигается целиком (и тянет свои связи),
 * продолжение по прямой укорачивается/удлиняется вместе с концом.
 */
export function stretchWall(walls: Wall[], id: number, end: 'a' | 'b', d: number): Wall[] {
  const w = walls.find((x) => x.id === id);
  if (!w || Math.abs(d) < 1e-9) return walls;
  const dir = unit(w);
  const delta = { x: dir.x * d, y: dir.y * d };
  const p = w[end];
  const perp = walls.find((x) => x.id !== id && !parallel(w, x) && (samePoint(p, x.a) || samePoint(p, x.b)));
  if (perp) return moveWall(walls, perp.id, dot(delta, normal(perp)));
  return walls.map((x) => {
    if (x.id === id) return { ...x, [end]: add(p, delta) };
    if (parallel(w, x) && (samePoint(p, x.a) || samePoint(p, x.b))) {
      return samePoint(p, x.a) ? { ...x, a: add(x.a, delta) } : { ...x, b: add(x.b, delta) };
    }
    return x;
  });
}

/** Самая короткая стена после правки (чтобы не дать стене схлопнуться). */
export const shortestWall = (walls: Wall[]) => Math.min(Infinity, ...walls.map(axisLength));

/**
 * Проёмы остаются на месте в пространстве, когда начало стены (a) сдвигается вдоль неё,
 * и вписываются в новую длину стены.
 */
export function keepOpenings(before: Wall[], after: Wall[], openings: Opening[]): Opening[] {
  const old = new Map(before.map((w) => [w.id, w]));
  const now = new Map(after.map((w) => [w.id, w]));
  return openings.map((o) => {
    const w0 = old.get(o.wallId);
    const w1 = now.get(o.wallId);
    if (!w0 || !w1 || w0 === w1) return o;
    const shift = dot({ x: w1.a.x - w0.a.x, y: w1.a.y - w0.a.y }, unit(w1));
    const len = axisLength(w1);
    const offset = Math.min(Math.max(o.offset - shift, 0), Math.max(0, len - o.width));
    return Math.abs(offset - o.offset) < 0.01 ? o : { ...o, offset: Math.round(offset) };
  });
}

/** Ортогональные стены: какая координата у стены «своя» (для прилипания при перемещении). */
export const isHorizontal = (w: Wall) => orientation(w) === 'h';
