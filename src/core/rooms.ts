import { mergeSides } from './formwork';
import { gridOutline, gridRects, rectGrid, type Grid, type PlanRect } from './foundation';
import { orientation, wallCorners, type WallGeometry } from './geometry';
import type { Point, Wall } from './types';

export interface Room {
  id: number;
  /** Площадь по полу (по внутренним граням стен), м² */
  areaM2: number;
  /** Комната как набор прямоугольников (для подсветки) */
  rects: PlanRect[];
  /** Точка для подписи */
  label: Point;
  /** Внутренние грани стен комнаты: длина в чистоте и направление внутрь комнаты */
  sides: RoomSide[];
}

export interface RoomSide {
  a: Point;
  b: Point;
  length: number;
  inward: Point;
}

/** Помещения меньше этой площади не считаем (щели между стенами), м² */
const MIN_ROOM_M2 = 0.5;

/**
 * Комнаты — связные области между стенами, не соединённые с улицей.
 * Сетка по граням всех стен; от края — заливка «улицы»; остальные свободные ячейки
 * разбиваются на связные компоненты.
 */
export function findRooms(walls: Wall[], geometry: Map<number, WallGeometry>): Room[] {
  const wallRects: PlanRect[] = [];
  for (const w of walls) {
    const g = geometry.get(w.id);
    if (!g || orientation(w) === 'other') continue;
    const c = wallCorners(g);
    wallRects.push({
      x0: Math.min(...c.map((p) => p.x)),
      x1: Math.max(...c.map((p) => p.x)),
      y0: Math.min(...c.map((p) => p.y)),
      y1: Math.max(...c.map((p) => p.y)),
    });
  }
  if (!wallRects.length) return [];

  const g = rectGrid(wallRects, 1000);
  const nx = g.xs.length - 1;
  const ny = g.ys.length - 1;
  // -1 — стена, 0 — улица, >0 — номер комнаты
  const label: number[][] = g.inside.map((col) => col.map((wall) => (wall ? -1 : NaN)));

  const fill = (si: number, sj: number, value: number) => {
    const stack: [number, number][] = [[si, sj]];
    label[si][sj] = value;
    while (stack.length) {
      const [i, j] = stack.pop()!;
      for (const [a, b] of [
        [i + 1, j],
        [i - 1, j],
        [i, j + 1],
        [i, j - 1],
      ]) {
        if (a < 0 || b < 0 || a >= nx || b >= ny || !Number.isNaN(label[a][b])) continue;
        label[a][b] = value;
        stack.push([a, b]);
      }
    }
  };

  fill(0, 0, 0);
  let next = 1;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (Number.isNaN(label[i][j])) fill(i, j, next++);

  const rooms: Room[] = [];
  for (let id = 1; id < next; id++) {
    const cells: Grid = { xs: g.xs, ys: g.ys, inside: label.map((col) => col.map((v) => v === id)) };
    let area = 0;
    let best = { score: -1, x: 0, y: 0 };
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        if (label[i][j] !== id) continue;
        const w = g.xs[i + 1] - g.xs[i];
        const h = g.ys[j + 1] - g.ys[j];
        const a = w * h;
        area += a;
        sx += a * (g.xs[i] + w / 2);
        sy += a * (g.ys[j] + h / 2);
        const score = Math.min(w, h);
        if (score > best.score) best = { score, x: g.xs[i] + w / 2, y: g.ys[j] + h / 2 };
      }
    }
    if (area / 1e6 < MIN_ROOM_M2) continue;
    const rects = gridRects(cells);
    // подпись в центре масс, если он внутри комнаты, иначе — в самой «толстой» ячейке
    const c = { x: sx / area, y: sy / area };
    const inside = rects.some((r) => c.x > r.x0 && c.x < r.x1 && c.y > r.y0 && c.y < r.y1);
    const inRoom = (p: Point) => rects.some((r) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1);
    const sides: RoomSide[] = mergeSides(gridOutline(cells)).map((sd) => {
      const dir = { x: (sd.b.x - sd.a.x) / sd.length, y: (sd.b.y - sd.a.y) / sd.length };
      const n = { x: -dir.y, y: dir.x };
      const mid = { x: (sd.a.x + sd.b.x) / 2, y: (sd.a.y + sd.b.y) / 2 };
      const inward = inRoom({ x: mid.x + n.x * 5, y: mid.y + n.y * 5 }) ? n : { x: -n.x, y: -n.y };
      return { a: sd.a, b: sd.b, length: sd.length, inward };
    });
    rooms.push({ id: 0, areaM2: area / 1e6, rects, label: inside ? c : { x: best.x, y: best.y }, sides });
  }

  // нумерация сверху вниз, слева направо
  rooms.sort((a, b) => a.label.y - b.label.y || a.label.x - b.label.x);
  rooms.forEach((r, i) => (r.id = i + 1));
  return rooms;
}
