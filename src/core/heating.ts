import type { PlanRect } from './foundation';
import type { Room } from './rooms';
import type { Point } from './types';

/** Водяной тёплый пол: трубы змейкой в стяжке, петли до коллектора. */
export interface HeatingSettings {
  enabled: boolean;
  /** Шаг укладки трубы, мм */
  step: number;
  /** Отступ трубы от стен, мм */
  wallOffset: number;
  /** Максимальная длина петли (с подводкой), м */
  maxLoopM: number;
  /** Подводка в одну сторону, если коллектор не поставлен на плане, мм */
  leadDefault: number;
  /** Подъём трубы к коллектору (на каждый конец петли), мм */
  riser: number;
  /** Запас трубы на каждую петлю — дотянуть до коллектора/техники, мм */
  reserve: number;
  /** Подводки через дверные проёмы (иначе — напрямую сквозь стены) */
  leadsViaDoors: boolean;
  /** Труба в бухтах, м */
  coilM: number;
  /** Крепление трубы к сетке — через, мм */
  clipStep: number;
  showPlan: boolean;
  show3d: boolean;
}

export const DEFAULT_HEATING: HeatingSettings = {
  enabled: true,
  step: 150,
  wallOffset: 150,
  maxLoopM: 80,
  leadDefault: 3000,
  riser: 500,
  reserve: 2000,
  leadsViaDoors: true,
  coilM: 200,
  clipStep: 400,
  showPlan: true,
  show3d: false,
};

export interface HeatingLoop {
  roomId: number;
  /** Номер петли (выход коллектора), с 1 */
  n: number;
  /** Труба в комнате, м */
  inRoomM: number;
  /** Подводка к коллектору туда и обратно, м */
  leadM: number;
  totalM: number;
  /** Змейка на плане, мм */
  path: Point[];
  /** Подводки от коллектора к началу и от конца змейки (если коллектор на плане) */
  leads: Point[][];
}

export interface HeatingResult {
  loops: HeatingLoop[];
  totalM: number;
  coils: number;
  /** Сколько петель в каждой бухте, м */
  coilLoads: number[];
  outputs: number;
  euroconus: number;
  clips: number;
  areaM2: number;
  /** Труба в комнатах без подводок, м */
  inRoomM: number;
  collectorPlaced: boolean;
  warnings: string[];
}

/** Точка внутри помещения */
export const roomContains = (room: Room, p: Point) =>
  room.rects.some((r) => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1);

/** Склеить прямоугольники комнаты, лежащие друг над другом с одинаковыми x. */
export function mergeRects(rects: PlanRect[]): PlanRect[] {
  const out = rects.map((r) => ({ ...r })).sort((a, b) => a.x0 - b.x0 || a.y0 - b.y0);
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = 0; j < out.length; j++) {
        const a = out[i];
        const b = out[j];
        if (i === j) continue;
        if (Math.abs(a.x0 - b.x0) < 1 && Math.abs(a.x1 - b.x1) < 1 && Math.abs(a.y1 - b.y0) < 1) {
          a.y1 = b.y1;
          out.splice(j, 1);
          merged = true;
          break;
        }
      }
    }
  }
  return out;
}

type Run = [Point, Point];

/** Прямые участки змейки в прямоугольнике: вдоль длинной стороны, через шаг. */
function rectRuns(r: PlanRect, step: number, off: number): Run[] {
  const x0 = r.x0 + off;
  const x1 = r.x1 - off;
  const y0 = r.y0 + off;
  const y1 = r.y1 - off;
  if (x1 - x0 < 100 || y1 - y0 < 100) return [];
  const horiz = x1 - x0 >= y1 - y0;
  const span = horiz ? y1 - y0 : x1 - x0;
  const n = Math.floor(span / step) + 1;
  const pad = (span - (n - 1) * step) / 2;
  const runs: Run[] = [];
  for (let i = 0; i < n; i++) {
    const c = (horiz ? y0 : x0) + pad + i * step;
    const a: Point = horiz ? { x: x0, y: c } : { x: c, y: y0 };
    const b: Point = horiz ? { x: x1, y: c } : { x: c, y: y1 };
    runs.push(i % 2 === 0 ? [a, b] : [b, a]);
  }
  return runs;
}

const manhattan = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function pathLength(p: Point[]) {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  return s;
}

/** Петля из подряд идущих участков: змейка + возврат к началу (подача и обратка у одного края). */
function loopPath(runs: Run[]): { path: Point[]; length: number } {
  const path = runs.flatMap(([a, b]) => [a, b]);
  const back = manhattan(path[path.length - 1], path[0]);
  return { path, length: pathLength(path) + back };
}

/**
 * Разбить участки на k групп подряд по парам: в петле чётное число проходов,
 * поэтому подача и обратка выходят у одного края комнаты.
 */
function chunk<T>(xs: T[], k: number): T[][] {
  const pairs = Math.ceil(xs.length / 2);
  const out: T[][] = [];
  for (let i = 0; i < k; i++) {
    const a = Math.min(xs.length, 2 * Math.round((i * pairs) / k));
    const b = Math.min(xs.length, 2 * Math.round(((i + 1) * pairs) / k));
    if (b > a) out.push(xs.slice(a, b));
  }
  return out;
}

/** Дверной проём для подводок: точки по обе стороны стены (в помещениях) */
export interface DoorPass {
  a: Point;
  b: Point;
}

/** Помещения, в которых точка (коллектор может стоять в стене — допуск) */
function roomsAt(rooms: Room[], p: Point, tol: number) {
  return rooms.filter((r) => r.rects.some((q) => p.x >= q.x0 - tol && p.x <= q.x1 + tol && p.y >= q.y0 - tol && p.y <= q.y1 + tol));
}

interface Node {
  p: Point;
  rooms: Set<number>;
  /** Индекс двери и сторона — для прохода сквозь проём */
  door?: number;
}

/**
 * Маршрут подводки от коллектора до точки в помещении: по помещениям и через дверные проёмы
 * (кратчайший по длине с прямыми углами). null — нет пути через двери.
 */
function routeThroughDoors(
  c: Point,
  target: Point,
  targetRoom: number,
  rooms: Room[],
  doors: DoorPass[],
  /** Сдвиг промежуточных точек, чтобы подводки разных петель не сливались */
  shift = 0,
): Point[] | null {
  const ids = (p: Point, tol: number) => new Set(roomsAt(rooms, p, tol).map((r) => r.id));
  const nodes: Node[] = [{ p: c, rooms: ids(c, 400) }];
  doors.forEach((d, i) => {
    nodes.push({ p: d.a, rooms: ids(d.a, 1), door: i });
    nodes.push({ p: d.b, rooms: ids(d.b, 1), door: i });
  });
  nodes.push({ p: target, rooms: new Set([targetRoom]) });
  const T = nodes.length - 1;
  const share = (a: Node, b: Node) => [...a.rooms].some((r) => b.rooms.has(r));

  const dist = nodes.map(() => Infinity);
  const prev = nodes.map(() => -1);
  const done = nodes.map(() => false);
  dist[0] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || u === T) break;
    done[u] = true;
    for (let v = 0; v < nodes.length; v++) {
      if (done[v] || v === u || v === 0) continue;
      const through = nodes[u].door != null && nodes[u].door === nodes[v].door;
      if (!through && !share(nodes[u], nodes[v])) continue;
      const w = through ? Math.hypot(nodes[u].p.x - nodes[v].p.x, nodes[u].p.y - nodes[v].p.y) : manhattan(nodes[u].p, nodes[v].p);
      if (dist[u] + w < dist[v]) {
        dist[v] = dist[u] + w;
        prev[v] = u;
      }
    }
  }
  if (dist[T] === Infinity) return null;
  const order: number[] = [];
  for (let v = T; v >= 0; v = prev[v]) order.unshift(v);
  for (const i of order) if (i !== T) nodes[i] = { ...nodes[i], p: { x: nodes[i].p.x + shift, y: nodes[i].p.y + shift } };

  // точки маршрута → ломаная с прямыми углами; к двери подходим и от неё уходим поперёк стены
  const out: Point[] = [nodes[order[0]].p];
  for (let i = 1; i < order.length; i++) {
    const a = nodes[order[i - 1]];
    const b = nodes[order[i]];
    const through = a.door != null && a.door === b.door;
    if (!through && a.p.x !== b.p.x && a.p.y !== b.p.y) {
      // поперёк стены у двери b — последний отрезок вдоль направления прохода
      const dirOf = (n: Node) => {
        const d = doors[n.door!];
        return Math.abs(d.a.x - d.b.x) > Math.abs(d.a.y - d.b.y) ? 'x' : 'y';
      };
      let corner: Point = { x: b.p.x, y: a.p.y };
      if (b.door != null) corner = dirOf(b) === 'x' ? { x: a.p.x, y: b.p.y } : { x: b.p.x, y: a.p.y };
      else if (a.door != null) corner = dirOf(a) === 'x' ? { x: b.p.x, y: a.p.y } : { x: a.p.x, y: b.p.y };
      out.push(corner);
    }
    out.push(b.p);
  }
  return out;
}


function pathLen(p: Point[]) {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  return s;
}

/** Подводки петли: подача (коллектор → начало змейки) и обратка (конец → коллектор). */
function leadPaths(c: Point, path: Point[], n: number, roomId: number, rooms: Room[], doors: DoorPass[]): Point[][] {
  const s = path[0];
  const e = path[path.length - 1];
  const go = (t: Point, d: number) =>
    routeThroughDoors(c, t, roomId, rooms, doors, d) ?? [
      { x: c.x + d, y: c.y + d },
      { x: c.x + d, y: t.y },
      t,
    ];
  const o = (n - 1) * 40;
  return [go(s, o), go(e, o + 20).reverse()];
}

export function computeHeating(
  rooms: Room[],
  s: HeatingSettings,
  collector: Point | null | undefined,
  /** Двери и все помещения (в т.ч. без тёплого пола) — подводки идут через них */
  doors: DoorPass[] = [],
  allRooms: Room[] = rooms,
): HeatingResult | null {
  if (!s.enabled || !rooms.length || s.step < 50) return null;
  const warnings: string[] = [];
  const loops: HeatingLoop[] = [];
  let n = 0;

  for (const room of rooms) {
    const runs = mergeRects(room.rects).flatMap((r) => {
      const rs = rectRuns(r, s.step, s.wallOffset);
      // начала петель — с той стороны, где коллектор
      if (collector && rs.length && manhattan(collector, rs[0][1]) < manhattan(collector, rs[0][0])) {
        return rs.map(([a, b]) => [b, a] as Run);
      }
      return rs;
    });
    if (!runs.length) continue;

    const leadsOf = (path: Point[], k: number) =>
      collector ? leadPaths(collector, path, k, room.id, allRooms, s.leadsViaDoors ? doors : []) : [];
    const leadFor = (path: Point[], k = n + 1) =>
      collector
        ? leadsOf(path, k).reduce((a, p) => a + pathLen(p), 0) + 2 * s.riser
        : 2 * (s.leadDefault + s.riser);

    // делим на петли, пока каждая (с подводкой) не уложится в максимум
    let groups: Run[][] = [runs];
    for (let k = 1; k <= Math.ceil(runs.length / 2); k++) {
      groups = chunk(runs, k);
      const ok = groups.every((g) => {
        const lp = loopPath(g);
        return (lp.length + leadFor(lp.path)) / 1000 <= s.maxLoopM;
      });
      if (ok) break;
    }
    for (const g of groups) {
      const lp = loopPath(g);
      n++;
      const lead = leadFor(lp.path, n);
      const total = (lp.length + lead + s.reserve) / 1000;
      if (total - s.reserve / 1000 > s.maxLoopM + 0.01) {
        warnings.push(`Петля ${n} (помещение ${room.id}) — ${total.toFixed(0)} м, больше ${s.maxLoopM} м: коллектор далеко.`);
      }
      loops.push({
        roomId: room.id,
        n,
        inRoomM: lp.length / 1000,
        leadM: lead / 1000,
        totalM: total,
        path: lp.path,
        leads: leadsOf(lp.path, n),
      });
    }
  }
  if (!loops.length) return null;

  // петли нельзя сращивать в стяжке — раскладываем по бухтам целиком
  const coilLoads: number[] = [];
  for (const l of [...loops].sort((a, b) => b.totalM - a.totalM)) {
    const i = coilLoads.findIndex((c) => c + l.totalM <= s.coilM);
    if (i >= 0) coilLoads[i] += l.totalM;
    else coilLoads.push(l.totalM);
  }
  const totalM = loops.reduce((a, l) => a + l.totalM, 0);
  const inRoom = loops.reduce((a, l) => a + l.inRoomM, 0);

  if (!collector) {
    warnings.unshift(
      `Не выбрано начало труб — поставьте коллектор на план. Пока подводка к каждой петле взята по ${(s.leadDefault / 1000).toFixed(1)} м в одну сторону.`,
    );
  }
  const lens = loops.map((l) => l.totalM);
  if (loops.length > 1 && Math.max(...lens) > 1.5 * Math.min(...lens)) {
    warnings.push('Петли сильно разные по длине — понадобится балансировка расходомерами на коллекторе.');
  }

  return {
    loops,
    totalM,
    coils: coilLoads.length,
    coilLoads,
    outputs: loops.length,
    euroconus: loops.length * 2,
    clips: Math.ceil((inRoom * 1000) / s.clipStep),
    areaM2: rooms.reduce((a, r) => a + r.areaM2, 0),
    inRoomM: inRoom,
    collectorPlaced: !!collector,
    warnings,
  };
}
