import type { Point, Wall, WallRole } from './types';

export const GEOM_EPS = 0.5;

export type Orientation = 'h' | 'v' | 'other';

export const dist = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
export const samePoint = (p: Point, q: Point) =>
  Math.abs(p.x - q.x) < GEOM_EPS && Math.abs(p.y - q.y) < GEOM_EPS;
export const axisLength = (w: Wall) => dist(w.a, w.b);

export function orientation(w: Wall): Orientation {
  if (Math.abs(w.a.y - w.b.y) < GEOM_EPS) return 'h';
  if (Math.abs(w.a.x - w.b.x) < GEOM_EPS) return 'v';
  return 'other';
}

const between = (v: number, a: number, b: number) =>
  v > Math.min(a, b) + GEOM_EPS && v < Math.max(a, b) - GEOM_EPS;

const isEndpoint = (p: Point, w: Wall) => samePoint(p, w.a) || samePoint(p, w.b);

/** Точка лежит на оси стены строго между её концами. */
export function onInterior(p: Point, w: Wall): boolean {
  const o = orientation(w);
  if (o === 'h') return Math.abs(p.y - w.a.y) < GEOM_EPS && between(p.x, w.a.x, w.b.x);
  if (o === 'v') return Math.abs(p.x - w.a.x) < GEOM_EPS && between(p.y, w.a.y, w.b.y);
  return false;
}

/**
 * Стык на конце стены:
 * free — свободный торец; corner — угол с перевязкой (ряды чередуются);
 * abut — стена упирается в соседнюю (Т-примыкание, перегородка), крепится анкерами;
 * through — стена проходит через стык, соседняя упирается в неё.
 */
export type JointKind = 'free' | 'corner' | 'abut' | 'through';

/** Удлинение (+) или укорочение (−) конца стены за точку оси в чётных и нечётных рядах, мм */
export interface EndExt {
  even: number;
  odd: number;
}

/**
 * Эффективная стена: origin — начало с учётом наибольшего захода в угол,
 * length — наибольшая длина кладки (по всем рядам). Конкретный ряд — rowSpan().
 */
export interface WallGeometry {
  wallId: number;
  origin: Point;
  dir: Point;
  length: number;
  axisLength: number;
  thickness: number;
  /** Наибольшее удлинение у начала (origin = a − dir·extStart) */
  extStart: number;
  extEnd: number;
  start: EndExt;
  end: EndExt;
  startKind: JointKind;
  endKind: JointKind;
}

export function computeWallGeometry(walls: Wall[], roles?: Map<number, WallRole>): Map<number, WallGeometry> {
  const ortho = walls.filter((w) => orientation(w) !== 'other' && axisLength(w) > GEOM_EPS);
  const res = new Map<number, WallGeometry>();
  for (const w of walls) {
    const len = axisLength(w);
    if (len < GEOM_EPS) continue;
    const dir = { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len };
    const isOrtho = orientation(w) !== 'other';
    const s = isOrtho ? endJoint(w, w.a, ortho, roles) : FREE;
    const e = isOrtho ? endJoint(w, w.b, ortho, roles) : FREE;
    const extStart = Math.max(s.ext.even, s.ext.odd);
    const extEnd = Math.max(e.ext.even, e.ext.odd);
    res.set(w.id, {
      wallId: w.id,
      origin: { x: w.a.x - dir.x * extStart, y: w.a.y - dir.y * extStart },
      dir,
      length: len + extStart + extEnd,
      axisLength: len,
      thickness: w.block.thickness,
      extStart,
      extEnd,
      start: s.ext,
      end: e.ext,
      startKind: s.kind,
      endKind: e.kind,
    });
  }
  return res;
}

/** Кладка ряда row: от x0 до x1 (в координатах от origin) и откуда вести сетку блоков. */
export function rowSpan(g: WallGeometry, row: number): { x0: number; x1: number; alignStart: boolean; alignEnd: boolean } {
  const p = row % 2 === 0 ? 'even' : 'odd';
  return {
    x0: g.extStart - g.start[p],
    x1: g.extStart + g.axisLength + g.end[p],
    alignStart: g.startKind === 'corner',
    alignEnd: g.endKind === 'corner',
  };
}

interface Joint {
  ext: EndExt;
  kind: JointKind;
}

const FREE: Joint = { ext: { even: 0, odd: 0 }, kind: 'free' };
const fixed = (v: number, kind: JointKind): Joint => ({ ext: { even: v, odd: v }, kind });

/** Стены той же ориентации, продолжающие w через точку p. */
function collinearAt(w: Wall, p: Point, walls: Wall[]): Wall[] {
  const o = orientation(w);
  return walls.filter((x) => x.id !== w.id && orientation(x) === o && isEndpoint(p, x));
}

function endJoint(w: Wall, p: Point, walls: Wall[], roles?: Map<number, WallRole>): Joint {
  const ow = orientation(w);
  const others = walls.filter((o) => o.id !== w.id);
  const perp = others.filter((o) => orientation(o) !== ow && (isEndpoint(p, o) || onInterior(p, o)));
  if (!perp.length) return FREE;

  const maxHalf = (ws: Wall[]) => Math.max(...ws.map((o) => o.block.thickness)) / 2;
  const colin = collinearAt(w, p, others);

  // Т-примыкание: торец упирается в сквозную стену
  if (perp.some((o) => onInterior(p, o))) return fixed(-maxHalf(perp), 'abut');

  const through = perp.filter((o) => collinearAt(o, p, others).length > 0);
  if (through.length) {
    if (!colin.length) return fixed(-maxHalf(through), 'abut');
    // крестовина: сквозной остаётся линия, нарисованная раньше
    const ourLine = Math.min(w.id, ...colin.map((c) => c.id));
    const theirLine = Math.min(...through.flatMap((o) => [o.id, ...collinearAt(o, p, others).map((c) => c.id)]));
    return ourLine < theirLine ? fixed(0, 'through') : fixed(-maxHalf(through), 'abut');
  }

  if (colin.length) return fixed(0, 'through');

  // L-угол
  const other = perp.reduce((a, b) => (b.block.thickness > a.block.thickness ? b : a));
  const half = other.block.thickness / 2;
  const iAmPartition = roles?.get(w.id) === 'partition';
  const otherPartition = roles?.get(other.id) === 'partition';

  if (iAmPartition !== otherPartition) {
    // Перегородка без перевязки: несущая проходит угол во всех рядах, перегородка упирается
    return iAmPartition ? fixed(-half, 'abut') : fixed(half, 'through');
  }
  if (iAmPartition && otherPartition) {
    return w.id < other.id ? fixed(half, 'through') : fixed(-half, 'abut');
  }
  // Перевязка: в чётных рядах угол проходит стена, нарисованная раньше, в нечётных — другая
  const first = w.id < other.id;
  return { ext: { even: first ? half : -half, odd: first ? -half : half }, kind: 'corner' };
}

/** Четыре угла прямоугольника стены на плане (по наибольшей длине кладки). */
export function wallCorners(g: Pick<WallGeometry, 'origin' | 'dir' | 'length' | 'thickness'>): Point[] {
  const n = { x: -g.dir.y, y: g.dir.x };
  const h = g.thickness / 2;
  const end = { x: g.origin.x + g.dir.x * g.length, y: g.origin.y + g.dir.y * g.length };
  return [
    { x: g.origin.x + n.x * h, y: g.origin.y + n.y * h },
    { x: end.x + n.x * h, y: end.y + n.y * h },
    { x: end.x - n.x * h, y: end.y - n.y * h },
    { x: g.origin.x - n.x * h, y: g.origin.y - n.y * h },
  ];
}
