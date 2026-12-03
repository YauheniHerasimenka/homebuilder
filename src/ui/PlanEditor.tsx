import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { FoundationResult } from '../core/foundation';
import type { Room } from '../core/rooms';
import { moveWall, shortestWall, stretchWall } from '../core/edit';
import { halvesFor, halvesLabel, magnetAxisLength, type MagnetBlock } from '../core/magnet';
import { halfGridFor, snapToHalves } from '../core/openings';
import { axisLength, dist, orientation, samePoint, wallCorners, type WallGeometry } from '../core/geometry';
import type { Column, Opening, OpeningKind, Point, SketchLine, SlabArea, Wall, WallRole } from '../core/types';

export type Tool = 'select' | 'wall' | 'window' | 'door' | 'slab' | 'line' | 'ruler' | 'collector' | 'column' | 'mauerlat';
export type Selection = { kind: 'wall' | 'opening' | 'slab' | 'line' | 'column' | 'mauerlat'; id: number } | null;

interface Props {
  walls: Wall[];
  openings: Opening[];
  geometry: Map<number, WallGeometry>;
  foundation: FoundationResult | null;
  roles: Map<number, WallRole>;
  /** С какой стороны стены улица (+1/−1), 0 — внутренняя стена */
  outerSide: Map<number, number>;
  rooms: Room[];
  /** Помещения без тёплого пола (null — тёплый пол не считается, номера не показываем) */
  noHeating: Set<number> | null;
  selection: Selection;
  tool: Tool;
  newWallThickness: number;
  /** Размер проёма для инструмента «Окно»/«Дверь» */
  placeWidth: number;
  fitToken: number;
  onAddWall: (a: Point, b: Point) => void;
  onAddOpening: (wallId: number, offset: number) => void;
  /** Дополнительные участки плиты */
  slabs: SlabArea[];
  onAddSlab: (r: Omit<SlabArea, 'id'>) => void;
  /** Линии-эскиз */
  lines: SketchLine[];
  onAddLine: (a: Point, b: Point) => void;
  columns: Column[];
  onAddColumn: (p: Point) => void;
  /** Мауэрлат: полоса по периметру (показываем при рисовании), ручные отрезки, ширина */
  mauerlat: { band: { x0: number; y0: number; x1: number; y1: number }[]; segs: { id: number; a: Point; b: Point }[]; width: number } | null;
  onAddMauerlat: (a: Point, b: Point) => void;
  /** Перетаскивание колонны: commit=false — предпросмотр */
  onColumnMove: (id: number, p: Point, commit: boolean) => void;
  /** Трубы тёплого пола (петли змейкой) и коллектор */
  pipes: Point[][][] | null;
  collector: Point | null;
  onPlaceCollector: (p: Point) => void;
  onSelect: (sel: Selection) => void;
  onMenu: (sel: NonNullable<Selection>, clientX: number, clientY: number) => void;
  /** Перетаскивание стен: предпросмотр и итог (в историю — только итог) */
  onWallsPreview: (walls: Wall[]) => void;
  onWallsCommit: (walls: Wall[]) => void;
  onOpeningPreview: (op: Opening) => void;
  onOpeningCommit: (op: Opening | null) => void;
  /** Магнит: блок для новых стен и шов; null — выключен */
  magnet: MagnetBlock | null;
}

interface View {
  /** пикселей на мм */
  scale: number;
  ox: number;
  oy: number;
}

type SnapKind = 'endpoint' | 'axis' | 'align' | 'grid' | 'magnet';
interface Snap {
  pt: Point;
  kind: SnapKind;
}

const STEPS = [10, 50, 100, 250, 500, 1000, 5000, 10000];
const niceStep = (minWorld: number) => STEPS.find((s) => s >= minWorld) ?? 50000;
const SNAP_PX = 12;

function hitTarget(target: EventTarget | null): NonNullable<Selection> | null {
  const el = target as Element | null;
  const ml = el?.closest('[data-mauerlat]');
  if (ml) return { kind: 'mauerlat', id: Number(ml.getAttribute('data-mauerlat')) };
  const col = el?.closest('[data-column]');
  if (col) return { kind: 'column', id: Number(col.getAttribute('data-column')) };
  const ln = el?.closest('[data-line]');
  if (ln) return { kind: 'line', id: Number(ln.getAttribute('data-line')) };
  const op = el?.closest('[data-opening]');
  if (op) return { kind: 'opening', id: Number(op.getAttribute('data-opening')) };
  const w = el?.closest('[data-wall]');
  if (w) return { kind: 'wall', id: Number(w.getAttribute('data-wall')) };
  const sl = el?.closest('[data-slab]');
  if (sl) return { kind: 'slab', id: Number(sl.getAttribute('data-slab')) };
  return null;
}

export function PlanEditor(props: Props) {
  const { walls, openings, geometry, selection, tool, newWallThickness, placeWidth } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ scale: 0.05, ox: 100, oy: 100 });
  const [chain, setChain] = useState<{ start: Point; first: Point } | null>(null);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [place, setPlace] = useState<{ wallId: number; offset: number } | null>(null);
  /** Инструмент «Плита»: первый угол и текущая точка */
  const [slabStart, setSlabStart] = useState<Point | null>(null);
  const [slabCursor, setSlabCursor] = useState<Point | null>(null);
  /** Линейка и линии: точка под курсором, начало линии, текущий замер */
  const [aux, setAux] = useState<Snap | null>(null);
  const [lineStart, setLineStart] = useState<Point | null>(null);
  const [ruler, setRuler] = useState<{ a: Point; b: Point | null } | null>(null);
  const [typed, setTyped] = useState('');
  const [panning, setPanning] = useState(false);
  const panRef = useRef<{ x: number; y: number } | null>(null);
  /** Перетаскивание в режиме «Выбор»: стена целиком, конец стены или проём вдоль стены */
  const dragRef = useRef<{
    kind: 'move' | 'stretch' | 'opening' | 'corner' | 'column';
    /** Колонна: центр на момент нажатия и последний предпросмотр */
    colStart?: Point;
    colLast?: Point;
    id: number;
    end?: 'a' | 'b';
    /** Угол: точка, стена выбирается по направлению первого движения */
    corner?: Point;
    /** Режим «Стена»: если не потянули — это обычный клик (начать стену) */
    clickPoint?: Point;
    start: Point;
    walls: Wall[];
    opening?: Opening;
    moved: boolean;
    lastWalls?: Wall[];
    lastOpening?: Opening;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = wrapRef.current!;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Вписать план в окно: при первом появлении размеров и по кнопке.
  const ready = size.w > 0 && size.h > 0;
  useEffect(() => {
    if (!ready) return;
    const pts = walls.flatMap((w) => [w.a, w.b]);
    if (!pts.length) {
      setView({ scale: 0.05, ox: size.w / 2, oy: size.h / 2 });
      return;
    }
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = 2000;
    const scale = Math.min(size.w / (maxX - minX + 2 * pad), size.h / (maxY - minY + 2 * pad));
    setView({ scale, ox: size.w / 2 - ((minX + maxX) / 2) * scale, oy: size.h / 2 - ((minY + maxY) / 2) * scale });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fitToken, ready]);

  // Колесо — масштаб относительно курсора (нужен non-passive слушатель).
  useEffect(() => {
    const el = wrapRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const f = Math.exp(-e.deltaY * 0.0015);
      setView((v) => {
        const scale = Math.min(Math.max(v.scale * f, 0.002), 2);
        const k = scale / v.scale;
        return { scale, ox: mx - (mx - v.ox) * k, oy: my - (my - v.oy) * k };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    setChain(null);
    setTyped('');
    setSnap(null);
    setPlace(null);
    setSlabStart(null);
    setSlabCursor(null);
    setAux(null);
    setLineStart(null);
    setRuler(null);
  }, [tool]);

  const S = (p: Point) => ({ x: p.x * view.scale + view.ox, y: p.y * view.scale + view.oy });
  const toWorld = (e: { clientX: number; clientY: number }): Point => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.ox) / view.scale, y: (e.clientY - r.top - view.oy) / view.scale };
  };

  const currentDir = (): Point => {
    if (!chain || !snap) return { x: 1, y: 0 };
    const dx = snap.pt.x - chain.start.x;
    const dy = snap.pt.y - chain.start.y;
    if (Math.abs(dx) >= Math.abs(dy)) return { x: dx < 0 ? -1 : 1, y: 0 };
    return { x: 0, y: dy < 0 ? -1 : 1 };
  };

  const typedLength = parseFloat(typed);
  const previewEnd: Point | null = chain
    ? typed && typedLength > 0
      ? (() => {
          const d = currentDir();
          return { x: chain.start.x + d.x * typedLength, y: chain.start.y + d.y * typedLength };
        })()
      : (snap?.pt ?? null)
    : null;

  function commit(b: Point) {
    if (!chain || samePoint(b, chain.start)) return;
    props.onAddWall(chain.start, b);
    setTyped('');
    if (samePoint(b, chain.first)) setChain(null);
    else setChain({ start: b, first: chain.first });
  }

  function endChain() {
    setChain(null);
    setTyped('');
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (tool === 'slab' && slabStart && e.key === 'Escape') {
        setSlabStart(null);
        e.preventDefault();
        return;
      }

      if (e.key === 'Escape' && (((tool === 'line' || tool === 'mauerlat') && lineStart) || (tool === 'ruler' && ruler))) {
        setLineStart(null);
        setRuler(null);
        e.preventDefault();
        return;
      }

      if (tool === 'wall' && chain) {
        if (/^[0-9]$/.test(e.key) || e.key === '.' || e.key === ',') {
          setTyped((s) => s + (e.key === ',' ? '.' : e.key));
          e.preventDefault();
          return;
        }
        if (e.key === 'Backspace') {
          setTyped((s) => s.slice(0, -1));
          e.preventDefault();
          return;
        }
        if (e.key === 'Enter') {
          if (previewEnd) commit(previewEnd);
          e.preventDefault();
          return;
        }
        if (e.key === 'Escape') {
          if (typed) setTyped('');
          else endChain();
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const canEdit = e.button === 0 && (tool === 'select' || (tool === 'wall' && !chain));
    if (canEdit) {
      const world = toWorld(e);
      const base = { start: world, walls, moved: false, clickPoint: tool === 'wall' ? world : undefined };
      const capture = () => {
        wrapRef.current!.setPointerCapture(e.pointerId);
        e.preventDefault();
      };
      // 1) ручка на конце выбранной стены
      const handle = (e.target as Element).closest('[data-handle]');
      if (handle) {
        const [id, end] = handle.getAttribute('data-handle')!.split(':');
        dragRef.current = { ...base, kind: 'stretch', id: Number(id), end: end as 'a' | 'b' };
        capture();
        return;
      }
      // 1б) колонна
      const hc = hitTarget(e.target);
      if (hc?.kind === 'column') {
        const c = props.columns.find((x) => x.id === hc.id);
        if (c) {
          if (tool === 'select') props.onSelect(hc);
          dragRef.current = { ...base, kind: 'column', id: c.id, colStart: { x: c.x, y: c.y } };
          capture();
          return;
        }
      }
      // 2) рядом с концом/углом стены
      const tol = SNAP_PX / view.scale;
      const corner = walls.flatMap((w) => [w.a, w.b]).find((p) => dist(p, world) < tol);
      if (corner) {
        dragRef.current = { ...base, kind: 'corner', id: -1, corner };
        capture();
        return;
      }
      // 3) проём или стена
      const h = hitTarget(e.target);
      if (h?.kind === 'wall' || h?.kind === 'opening') {
        if (tool === 'select') props.onSelect(h);
        dragRef.current = {
          ...base,
          kind: h.kind === 'wall' ? 'move' : 'opening',
          id: h.id,
          opening: h.kind === 'opening' ? openings.find((o) => o.id === h.id) : undefined,
        };
        capture();
        return;
      }
    }
    const hit = hitTarget(e.target);
    const startPan = e.button === 1 || (e.button === 0 && tool === 'select' && !hit);
    if (startPan) {
      if (e.button === 0) props.onSelect(null);
      panRef.current = { x: e.clientX, y: e.clientY };
      setPanning(true);
      wrapRef.current!.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;

    if (tool === 'select') {
      props.onSelect(hit);
      return;
    }
    if (tool === 'window' || tool === 'door') {
      const p = findPlacement(toWorld(e), walls, placeWidth, view.scale);
      if (p) props.onAddOpening(p.wallId, p.offset);
      return;
    }
    if (tool === 'slab') {
      const pt = slabSnap(toWorld(e));
      if (!slabStart) {
        setSlabStart(pt);
      } else {
        if (Math.abs(pt.x - slabStart.x) >= 100 && Math.abs(pt.y - slabStart.y) >= 100) {
          props.onAddSlab({ x0: slabStart.x, y0: slabStart.y, x1: pt.x, y1: pt.y });
        }
        setSlabStart(null);
      }
      return;
    }
    if (tool === 'collector') {
      props.onPlaceCollector(auxSnap(toWorld(e), null, true).pt);
      return;
    }
    if (tool === 'column') {
      props.onAddColumn(computeSnap(toWorld(e), walls, null, view.scale).pt);
      return;
    }
    if (tool === 'ruler' || tool === 'line') {
      const s = auxSnap(toWorld(e), auxAnchor(), e.shiftKey);
      setAux(s);
      if (tool === 'ruler') {
        setRuler(ruler && !ruler.b ? { a: ruler.a, b: s.pt } : { a: s.pt, b: null });
      } else if (!lineStart) {
        setLineStart(s.pt);
      } else if (!samePoint(s.pt, lineStart)) {
        props.onAddLine(lineStart, s.pt);
        setLineStart(s.pt);
      }
      return;
    }
    if (tool === 'mauerlat') {
      const s = auxSnap(toWorld(e), lineStart, e.shiftKey);
      setAux(s);
      if (!lineStart) setLineStart(s.pt);
      else if (!samePoint(s.pt, lineStart)) {
        props.onAddMauerlat(lineStart, s.pt);
        setLineStart(s.pt);
      }
      return;
    }
    const s = computeSnap(toWorld(e), walls, chain?.start ?? null, view.scale, props.magnet);
    setSnap(s);
    if (!chain) {
      setChain({ start: s.pt, first: s.pt });
      setTyped('');
    } else {
      commit(s.pt);
    }
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag) {
      const p = toWorld(e);
      const delta = { x: p.x - drag.start.x, y: p.y - drag.start.y };
      if (!drag.moved && Math.hypot(delta.x, delta.y) * view.scale < 4) return;
      if (!drag.moved) {
        if (drag.kind === 'corner' && drag.corner) {
          const at = drag.walls.filter((w) => samePoint(w.a, drag.corner!) || samePoint(w.b, drag.corner!));
          const along = (w: Wall) => {
            const l = axisLength(w) || 1;
            return Math.abs(((w.b.x - w.a.x) * delta.x + (w.b.y - w.a.y) * delta.y) / l);
          };
          const w = at.sort((x, y) => along(y) - along(x))[0];
          if (!w) return;
          drag.kind = 'stretch';
          drag.id = w.id;
          drag.end = samePoint(w.a, drag.corner) ? 'a' : 'b';
          if (tool === 'select') props.onSelect({ kind: 'wall', id: w.id });
        }
        drag.moved = true;
        setDragging(true);
      }
      dragStep(drag, delta);
      return;
    }
    if (panRef.current) {
      const dx = e.clientX - panRef.current.x;
      const dy = e.clientY - panRef.current.y;
      panRef.current = { x: e.clientX, y: e.clientY };
      setView((v) => ({ ...v, ox: v.ox + dx, oy: v.oy + dy }));
      return;
    }
    if (tool === 'wall') setSnap(computeSnap(toWorld(e), walls, chain?.start ?? null, view.scale, props.magnet));
    if (tool === 'column') setSnap(computeSnap(toWorld(e), walls, null, view.scale));
    if (tool === 'window' || tool === 'door') setPlace(findPlacement(toWorld(e), walls, placeWidth, view.scale));
    if (tool === 'slab') setSlabCursor(slabSnap(toWorld(e)));
    if (tool === 'ruler' || tool === 'line' || tool === 'collector' || tool === 'mauerlat')
      setAux(auxSnap(toWorld(e), auxAnchor(), e.shiftKey));
  }

  /** От какой точки ведём линию/замер (для ортогональности) */
  function auxAnchor(): Point | null {
    if (tool === 'line' || tool === 'mauerlat') return lineStart;
    return ruler && !ruler.b ? ruler.a : null;
  }

  /**
   * Прилипание для линейки и линий: к точкам (концы и углы стен, края плит, концы линий),
   * затем к граням; от начальной точки — по горизонтали/вертикали (Shift — под любым углом).
   */
  function auxSnap(raw: Point, start: Point | null, free: boolean): Snap {
    const tol = SNAP_PX / view.scale;
    const geo = [...geometry.values()];
    const pts: Point[] = [
      ...walls.flatMap((w) => [w.a, w.b]),
      ...geo.flatMap((g) => wallCorners(g)),
      ...(props.foundation?.outline.flat() ?? []),
      ...props.slabs.flatMap((r) => [
        { x: r.x0, y: r.y0 },
        { x: r.x1, y: r.y0 },
        { x: r.x1, y: r.y1 },
        { x: r.x0, y: r.y1 },
      ]),
      ...props.lines.flatMap((l) => [l.a, l.b]),
      ...props.columns.map((c) => ({ x: c.x, y: c.y })),
      ...(props.mauerlat?.segs.flatMap((g) => [g.a, g.b]) ?? []),
    ];
    let best: Point | null = null;
    let d = tol;
    for (const p of pts) {
      const k = dist(p, raw);
      if (k < d) {
        d = k;
        best = p;
      }
    }
    if (best) return { pt: best, kind: 'endpoint' };

    const segs: [Point, Point][] = [
      ...geo.flatMap((g) => {
        const c = wallCorners(g);
        return c.map((p, i) => [p, c[(i + 1) % c.length]] as [Point, Point]);
      }),
      ...(props.foundation?.outline ?? []),
      ...props.lines.map((l) => [l.a, l.b] as [Point, Point]),
      // ось мауэрлата по периметру — чтобы ручной отрезок начинался от неё
      ...(tool === 'mauerlat' && props.mauerlat
        ? props.mauerlat.band.flatMap((r): [Point, Point][] =>
            r.x1 - r.x0 >= r.y1 - r.y0
              ? [[{ x: r.x0, y: (r.y0 + r.y1) / 2 }, { x: r.x1, y: (r.y0 + r.y1) / 2 }]]
              : [[{ x: (r.x0 + r.x1) / 2, y: r.y0 }, { x: (r.x0 + r.x1) / 2, y: r.y1 }]],
          )
        : []),
    ];
    const step = niceStep(8 / view.scale);
    if (start && !free) {
      const horiz = Math.abs(raw.x - start.x) >= Math.abs(raw.y - start.y);
      const c = horiz ? start.y : start.x;
      const along = horiz ? raw.x : raw.y;
      const s0 = horiz ? start.x : start.y;
      let v = s0 + Math.round((along - s0) / step) * step;
      let kind: SnapKind = 'grid';
      let dd = tol;
      for (const [p, q] of segs) {
        const p1 = horiz ? p.y : p.x;
        const q1 = horiz ? q.y : q.x;
        if (p1 === q1 || (p1 - c) * (q1 - c) > 0) continue;
        const t = (c - p1) / (q1 - p1);
        const x = horiz ? p.x + (q.x - p.x) * t : p.y + (q.y - p.y) * t;
        if (Math.abs(x - along) < dd) {
          dd = Math.abs(x - along);
          v = x;
          kind = 'axis';
        }
      }
      return { pt: horiz ? { x: v, y: start.y } : { x: start.x, y: v }, kind };
    }
    let edge: Point | null = null;
    d = tol;
    for (const [p, q] of segs) {
      const c = closestOnSegment(p, q, raw);
      const k = dist(c, raw);
      if (k < d) {
        d = k;
        edge = c;
      }
    }
    if (edge) return { pt: edge, kind: 'axis' };
    return { pt: { x: Math.round(raw.x / step) * step, y: Math.round(raw.y / step) * step }, kind: 'grid' };
  }

  /** Прилипание угла плиты: по x и y отдельно к краям плиты/концам стен, иначе — к сетке. */
  function slabSnap(raw: Point): Point {
    const tol = SNAP_PX / view.scale;
    const step = niceStep(8 / view.scale);
    const pts: Point[] = [
      ...walls.flatMap((w) => [w.a, w.b]),
      ...(props.foundation?.outline.flat() ?? []),
      ...props.slabs.flatMap((r) => [
        { x: r.x0, y: r.y0 },
        { x: r.x1, y: r.y1 },
      ]),
    ];
    const pick = (v: number, cands: number[]) => {
      let best = Math.round(v / step) * step;
      let d = tol;
      for (const c of cands) {
        if (Math.abs(c - v) < d) {
          d = Math.abs(c - v);
          best = c;
        }
      }
      return best;
    };
    return { x: pick(raw.x, pts.map((p) => p.x)), y: pick(raw.y, pts.map((p) => p.y)) };
  }

  /** Один шаг перетаскивания: считаем новое положение от снимка на момент нажатия. */
  function dragStep(drag: NonNullable<typeof dragRef.current>, delta: Point) {
    if (drag.kind === 'column' && drag.colStart) {
      const raw = { x: drag.colStart.x + delta.x, y: drag.colStart.y + delta.y };
      const s = computeSnap(raw, walls, null, view.scale);
      drag.colLast = s.pt;
      props.onColumnMove(drag.id, s.pt, false);
      return;
    }
    const w = drag.walls.find((x) => x.id === (drag.kind === 'opening' ? drag.opening?.wallId : drag.id));
    if (!w) return;
    const len = axisLength(w) || 1;
    const dir = { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len };
    const n = { x: -dir.y, y: dir.x };
    const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
    const others = drag.walls.filter((x) => x.id !== w.id).flatMap((x) => [x.a, x.b]);

    const mag = (x: Wall): MagnetBlock | null =>
      props.magnet ? { length: x.block.length, thickness: x.block.thickness, joint: props.magnet.joint } : null;

    if (drag.kind === 'move') {
      const c0 = dot(w.a, n);
      let c = snapValue(c0 + dot(delta, n), others.map((q) => dot(q, n)));
      // магнит: длина примыкающей поперечной стены — кратна половине блока
      const nb = drag.walls.find(
        (x) =>
          x.id !== w.id &&
          orientation(x) !== orientation(w) &&
          [x.a, x.b].some((q) => samePoint(q, w.a) || samePoint(q, w.b)),
      );
      const m = nb && mag(nb);
      if (nb && m) {
        const far = [nb.a, nb.b].find((q) => !samePoint(q, w.a) && !samePoint(q, w.b)) ?? nb.a;
        const cf = dot(far, n);
        const raw = c0 + dot(delta, n) - cf;
        c = cf + Math.sign(raw || 1) * magnetAxisLength(raw, m).length;
      }
      const next = moveWall(drag.walls, w.id, c - c0);
      if (shortestWall(next) < 100) return;
      drag.lastWalls = next;
      props.onWallsPreview(next);
    } else if (drag.kind === 'stretch' && drag.end) {
      const pt = w[drag.end];
      const t0 = dot(pt, dir);
      const cands = others.filter((q) => !samePoint(q, pt)).map((q) => dot(q, dir));
      let t = snapValue(t0 + dot(delta, dir), cands);
      const m = mag(w);
      if (m) {
        const tOther = dot(w[drag.end === 'a' ? 'b' : 'a'], dir);
        const raw = t0 + dot(delta, dir) - tOther;
        t = tOther + Math.sign(raw || 1) * magnetAxisLength(raw, m).length;
      }
      const next = stretchWall(drag.walls, w.id, drag.end, t - t0);
      if (shortestWall(next) < 100) return;
      drag.lastWalls = next;
      props.onWallsPreview(next);
    } else if (drag.kind === 'opening' && drag.opening) {
      const step = Math.max(10, niceStep(6 / view.scale));
      const raw = drag.opening.offset + dot(delta, dir);
      const g = geometry.get(w.id);
      // магнит: шаг — половина блока от начала раскладки ряда
      const snapped =
        props.magnet && g
          ? snapToHalves({ ...drag.opening, offset: raw }, 'move', halfGridFor(g, w.block.length, props.magnet.joint)).offset
          : Math.round(raw / step) * step;
      const offset = Math.min(Math.max(snapped, 0), Math.max(0, len - drag.opening.width));
      drag.lastOpening = { ...drag.opening, offset };
      props.onOpeningPreview(drag.lastOpening);
    }
  }

  /** Прилипание значения: к ближайшему кандидату в пределах допуска, иначе — к сетке. */
  function snapValue(v: number, cands: number[]) {
    const tol = SNAP_PX / view.scale;
    const step = niceStep(8 / view.scale);
    let best = Math.round(v / step) * step;
    let d = tol;
    for (const c of cands) {
      if (Math.abs(c - v) < d) {
        d = Math.abs(c - v);
        best = c;
      }
    }
    return best;
  }

  function onPointerUp() {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && !drag.moved && drag.clickPoint && tool === 'wall') {
      const s = computeSnap(drag.clickPoint, walls, null, view.scale);
      setSnap(s);
      setChain({ start: s.pt, first: s.pt });
      setTyped('');
    }
    if (drag?.moved) {
      setDragging(false);
      if (drag.kind === 'column') props.onColumnMove(drag.id, drag.colLast ?? drag.colStart!, true);
      else if (drag.kind === 'opening') props.onOpeningCommit(drag.lastOpening ?? null);
      else if (drag.lastWalls) props.onWallsCommit(drag.lastWalls);
      else props.onWallsCommit(drag.walls);
    }
    panRef.current = null;
    setPanning(false);
  }

  const cursor = panning || dragging ? 'grabbing' : tool === 'select' ? 'default' : 'crosshair';
  const wallById = new Map(walls.map((w) => [w.id, w]));
  const selOpening = selection?.kind === 'opening' ? openings.find((o) => o.id === selection.id) : undefined;
  const placeKind: OpeningKind = tool === 'door' ? 'door' : 'window';
  const ghost: Opening | null =
    place && (tool === 'window' || tool === 'door')
      ? { id: -1, wallId: place.wallId, kind: placeKind, offset: place.offset, width: placeWidth, height: 0, sill: 0 }
      : null;

  return (
    <div
      ref={wrapRef}
      className={`plan tool-${tool}`}
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => setPlace(null)}
      onDoubleClick={() => {
        endChain();
        setLineStart(null);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (chain) {
          endChain();
          return;
        }
        if (slabStart) {
          setSlabStart(null);
          return;
        }
        if (lineStart || ruler) {
          setLineStart(null);
          setRuler(null);
          return;
        }
        const hit = hitTarget(e.target);
        if (hit) props.onMenu(hit, e.clientX, e.clientY);
      }}
    >
      <svg width="100%" height="100%">
        {ready && <Grid view={view} w={size.w} h={size.h} />}

        {props.foundation && (
          <g className="slab">
            {props.foundation.slab.map((r, i) => {
              const a = S({ x: r.x0, y: r.y0 });
              const b = S({ x: r.x1, y: r.y1 });
              return <rect key={i} x={a.x} y={a.y} width={b.x - a.x} height={b.y - a.y} />;
            })}
            <path
              className="slab-outline"
              d={props.foundation.outline
                .map(([p, q]) => {
                  const a = S(p);
                  const b = S(q);
                  return `M${a.x},${a.y}L${b.x},${b.y}`;
                })
                .join('')}
            />
          </g>
        )}

        {props.rooms.map((room) => (
          <g key={`room${room.id}`} className="room">
            {room.rects.map((r, i) => {
              const a = S({ x: r.x0, y: r.y0 });
              const b = S({ x: r.x1, y: r.y1 });
              return <rect key={i} x={a.x} y={a.y} width={b.x - a.x} height={b.y - a.y} />;
            })}
          </g>
        ))}

        {props.slabs.map((r) => {
          const a = S({ x: Math.min(r.x0, r.x1), y: Math.min(r.y0, r.y1) });
          const b = S({ x: Math.max(r.x0, r.x1), y: Math.max(r.y0, r.y1) });
          const sel = selection?.kind === 'slab' && selection.id === r.id;
          return (
            <rect
              key={`sl${r.id}`}
              data-slab={r.id}
              x={a.x}
              y={a.y}
              width={b.x - a.x}
              height={b.y - a.y}
              className={`extra-slab${sel ? ' selected' : ''}`}
            />
          );
        })}

        {tool === 'slab' && slabStart && slabCursor && (
          <SlabPreview a={slabStart} b={slabCursor} S={S} />
        )}
        {tool === 'slab' && slabCursor && !slabStart && (
          <circle cx={S(slabCursor).x} cy={S(slabCursor).y} r={3} className="snap snap-dot" />
        )}

        {walls.map((w) => {
          const g = geometry.get(w.id);
          if (!g) return null;
          const pts = wallCorners(g)
            .map(S)
            .map((p) => `${p.x},${p.y}`)
            .join(' ');
          const sel = selection?.kind === 'wall' && selection.id === w.id;
          const role = props.roles.get(w.id) ?? 'exterior';
          return (
            <polygon key={w.id} data-wall={w.id} points={pts} className={`wall ${role}${sel ? ' selected' : ''}`} />
          );
        })}

        {walls.map((w) => {
          const a = S(w.a);
          const b = S(w.b);
          return <line key={`ax${w.id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="wall-axis" />;
        })}

        {openings.map((op) => {
          const w = wallById.get(op.wallId);
          if (!w) return null;
          const sel = selection?.kind === 'opening' && selection.id === op.id;
          return <OpeningSymbol key={`op${op.id}`} op={op} wall={w} S={S} scale={view.scale} selected={sel} />;
        })}

        {props.mauerlat && tool === 'mauerlat' &&
          props.mauerlat.band.map((r, i) => {
            const a = S({ x: r.x0, y: r.y0 });
            const b = S({ x: r.x1, y: r.y1 });
            return <rect key={`mb${i}`} x={a.x} y={a.y} width={b.x - a.x} height={b.y - a.y} className="mauerlat-band" />;
          })}
        {props.mauerlat?.segs.map((g) => {
          const a = S(g.a);
          const b = S(g.b);
          const sel = selection?.kind === 'mauerlat' && selection.id === g.id;
          return (
            <g key={`ms${g.id}`} data-mauerlat={g.id} className={`mauerlat-seg${sel ? ' selected' : ''}`}>
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                style={{ strokeWidth: Math.max(4, props.mauerlat!.width * view.scale) }}
              />
            </g>
          );
        })}
        {tool === 'mauerlat' && lineStart && aux && !samePoint(lineStart, aux.pt) && (
          <g className="mauerlat-seg preview">
            <line
              x1={S(lineStart).x}
              y1={S(lineStart).y}
              x2={S(aux.pt).x}
              y2={S(aux.pt).y}
              style={{ strokeWidth: Math.max(4, (props.mauerlat?.width ?? 150) * view.scale) }}
            />
            <Dimension
              a={S(lineStart)}
              b={S(aux.pt)}
              offset={16}
              text={String(Math.round(dist(lineStart, aux.pt)))}
              muted={false}
              accent
            />
          </g>
        )}
        {tool === 'mauerlat' && aux && <SnapMarker p={S(aux.pt)} kind={aux.kind} />}
        {props.columns.map((c) => {
          const a = S({ x: c.x - c.w / 2, y: c.y - c.d / 2 });
          const b = S({ x: c.x + c.w / 2, y: c.y + c.d / 2 });
          const sel = selection?.kind === 'column' && selection.id === c.id;
          return (
            <rect
              key={`col${c.id}`}
              data-column={c.id}
              x={a.x}
              y={a.y}
              width={Math.max(4, b.x - a.x)}
              height={Math.max(4, b.y - a.y)}
              className={`column${sel ? ' selected' : ''}`}
            />
          );
        })}
        {tool === 'column' && snap && <SnapMarker p={S(snap.pt)} kind={snap.kind} />}

        {props.pipes?.map((parts, i) =>
          parts.map((path, k) => (
            <polyline
              key={`pipe${i}-${k}`}
              points={path.map((q) => S(q)).map((q) => `${q.x},${q.y}`).join(' ')}
              className={k === 0 ? 'pipe' : 'pipe lead'}
              style={{ stroke: PIPE_COLORS[i % PIPE_COLORS.length] }}
            />
          )),
        )}
        {props.collector && (
          <g className="collector">
            <rect x={S(props.collector).x - 9} y={S(props.collector).y - 9} width={18} height={18} rx={3} />
            <text x={S(props.collector).x} y={S(props.collector).y + 1}>
              К
            </text>
          </g>
        )}

        {props.lines.map((l) => {
          const a = S(l.a);
          const b = S(l.b);
          const sel = selection?.kind === 'line' && selection.id === l.id;
          return (
            <g key={`ln${l.id}`} data-line={l.id} className={`sketch ${l.style}${sel ? ' selected' : ''}`}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="sketch-hit" />
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="sketch-line" />
            </g>
          );
        })}
        {selection?.kind === 'line' &&
          (() => {
            const l = props.lines.find((x) => x.id === selection.id);
            return l ? (
              <Dimension a={S(l.a)} b={S(l.b)} offset={14} text={String(Math.round(dist(l.a, l.b)))} muted={false} accent />
            ) : null;
          })()}
        {tool === 'line' && lineStart && aux && !samePoint(lineStart, aux.pt) && (
          <g className="sketch dash preview">
            <line x1={S(lineStart).x} y1={S(lineStart).y} x2={S(aux.pt).x} y2={S(aux.pt).y} className="sketch-line" />
            <Dimension
              a={S(lineStart)}
              b={S(aux.pt)}
              offset={14}
              text={String(Math.round(dist(lineStart, aux.pt)))}
              muted={false}
              accent
            />
          </g>
        )}

        {walls.map((w) => {
          // размер по оси: у наружных стен — снаружи; у внутренних — только у выбранной
          const sel = selection?.kind === 'wall' && selection.id === w.id;
          const side = props.outerSide.get(w.id) ?? 1;
          if (side === 0 && !sel) return null;
          return (
            <Dimension
              key={`dim${w.id}`}
              a={S(w.a)}
              b={S(w.b)}
              offset={(side || 1) * ((w.block.thickness / 2) * view.scale + 12)}
              text={String(Math.round(dist(w.a, w.b)))}
              muted={selection != null && !sel}
            />
          );
        })}

        {tool === 'select' &&
          selection?.kind === 'wall' &&
          wallById.get(selection.id) &&
          (() => {
            const w = wallById.get(selection.id)!;
            const horiz = orientation(w) === 'h';
            return (['a', 'b'] as const).map((end) => {
              const p = S(w[end]);
              return (
                <rect
                  key={`h${end}`}
                  data-handle={`${w.id}:${end}`}
                  x={p.x - 6}
                  y={p.y - 6}
                  width={12}
                  height={12}
                  className="handle"
                  style={{ cursor: horiz ? 'ew-resize' : 'ns-resize' }}
                />
              );
            });
          })()}

        {selOpening && wallById.get(selOpening.wallId) && (
          <OpeningDims
            op={selOpening}
            wall={wallById.get(selOpening.wallId)!}
            S={S}
            scale={view.scale}
            side={props.outerSide.get(selOpening.wallId) || 1}
          />
        )}
        {ghost && wallById.get(ghost.wallId) && (
          <>
            <OpeningSymbol op={ghost} wall={wallById.get(ghost.wallId)!} S={S} scale={view.scale} selected ghost />
            <OpeningDims
              op={ghost}
              wall={wallById.get(ghost.wallId)!}
              S={S}
              scale={view.scale}
              side={props.outerSide.get(ghost.wallId) || 1}
            />
          </>
        )}

        {chain && previewEnd && !samePoint(chain.start, previewEnd) && (
          <Preview
            a={chain.start}
            b={previewEnd}
            thickness={newWallThickness}
            S={S}
            scale={view.scale}
            text={
              typed
                ? `${typed}▌`
                : props.magnet
                  ? `${Math.round(dist(chain.start, previewEnd))} · ${halvesLabel(halvesFor(dist(chain.start, previewEnd), props.magnet))}`
                  : String(Math.round(dist(chain.start, previewEnd)))
            }
          />
        )}

        {props.rooms.flatMap((room) =>
          room.sides.map((sd, i) => {
            const a = S(sd.a);
            const b = S(sd.b);
            // Dimension сдвигает подпись по нормали (−dy, dx) — порядок концов выбираем так, чтобы она смотрела внутрь
            const len = sd.length || 1;
            const nx = -(sd.b.y - sd.a.y) / len;
            const ny = (sd.b.x - sd.a.x) / len;
            const inwardSame = nx * sd.inward.x + ny * sd.inward.y > 0;
            return (
              <Dimension
                key={`in${room.id}-${i}`}
                a={inwardSame ? a : b}
                b={inwardSame ? b : a}
                offset={10}
                text={String(Math.round(sd.length))}
                muted={false}
                inner
              />
            );
          }),
        )}

        {props.rooms.map((room) => {
          const p = S(room.label);
          return (
            <g key={`rl${room.id}`}>
              {props.noHeating && (
                <text x={p.x} y={p.y - 15} className="room-num">
                  Пом. {room.id}
                  {props.noHeating.has(room.id) ? ' · без тёплого пола' : ''}
                </text>
              )}
              <text x={p.x} y={p.y} className="room-label">
                {room.areaM2.toLocaleString('ru-RU', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} м²
              </text>
            </g>
          );
        })}

        {chain && <circle cx={S(chain.start).x} cy={S(chain.start).y} r={4} className="chain-start" />}
        {tool === 'wall' && snap && !typed && <SnapMarker p={S(snap.pt)} kind={snap.kind} />}
        {tool === 'ruler' && ruler && (ruler.b ?? aux?.pt) && <RulerView a={ruler.a} b={(ruler.b ?? aux?.pt)!} S={S} />}
        {(tool === 'ruler' || tool === 'line') && aux && <SnapMarker p={S(aux.pt)} kind={aux.kind} />}
        {tool === 'collector' && aux && (
          <rect x={S(aux.pt).x - 9} y={S(aux.pt).y - 9} width={18} height={18} rx={3} className="collector-ghost" />
        )}
      </svg>

      {props.rooms.length > 0 && (
        <div className="plan-total">
          Площадь комнат:{' '}
          <b>
            {props.rooms
              .reduce((a, r) => a + r.areaM2, 0)
              .toLocaleString('ru-RU', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}{' '}
            м²
          </b>{' '}
          · {props.rooms.length} пом.
        </div>
      )}
      <div className="plan-hint">
        {hint(tool, tool === 'line' || tool === 'mauerlat' ? !!lineStart : tool === 'ruler' ? !!ruler && !ruler.b : !!chain)}
      </div>
    </div>
  );
}

function SlabPreview({ a, b, S }: { a: Point; b: Point; S: (p: Point) => Point }) {
  const p0 = S({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) });
  const p1 = S({ x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) });
  const w = Math.abs(b.x - a.x);
  const d = Math.abs(b.y - a.y);
  return (
    <g>
      <rect x={p0.x} y={p0.y} width={p1.x - p0.x} height={p1.y - p0.y} className="extra-slab preview" />
      <text x={(p0.x + p1.x) / 2} y={p0.y - 8} className="dim accent">
        {Math.round(w)}
      </text>
      <text
        x={p1.x + 8}
        y={(p0.y + p1.y) / 2}
        className="dim accent"
        transform={`rotate(90 ${p1.x + 8} ${(p0.y + p1.y) / 2})`}
      >
        {Math.round(d)}
      </text>
    </g>
  );
}

/** Цвета петель тёплого пола */
export const PIPE_COLORS = ['#e2522f', '#d9822b', '#c23b8a', '#7a5af0', '#2f9e8f', '#b8862f'];

function closestOnSegment(p: Point, q: Point, r: Point): Point {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const l = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((r.x - p.x) * dx + (r.y - p.y) * dy) / l));
  return { x: p.x + dx * t, y: p.y + dy * t };
}

/** Замер линейкой: отрезок, длина, а для наклонного — ещё катеты */
function RulerView({ a, b, S }: { a: Point; b: Point; S: (p: Point) => Point }) {
  const len = dist(a, b);
  if (len < 1) return null;
  const pa = S(a);
  const pb = S(b);
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  const diag = dx > 1 && dy > 1;
  const mx = (pa.x + pb.x) / 2;
  const my = (pa.y + pb.y) / 2;
  return (
    <g className="ruler">
      {diag && <path d={`M${pa.x},${pa.y}L${pb.x},${pa.y}L${pb.x},${pb.y}`} className="ruler-legs" />}
      <line x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} className="ruler-line" />
      <circle cx={pa.x} cy={pa.y} r={3} className="ruler-end" />
      <circle cx={pb.x} cy={pb.y} r={3} className="ruler-end" />
      <text x={mx} y={my - 12} className="ruler-label">
        {Math.round(len)} мм
      </text>
      {diag && (
        <text x={mx} y={my + 12} className="ruler-label sub">
          ↔ {Math.round(dx)} · ↕ {Math.round(dy)}
        </text>
      )}
    </g>
  );
}

function hint(tool: Tool, drawing: boolean) {
  if (tool === 'mauerlat') {
    return drawing
      ? 'Клик — следующая точка · Shift — под любым углом · Esc / ПКМ / двойной клик — закончить'
      : 'Клик — начать отрезок мауэрлата (например, от периметра к колонне) · прилипает к оси мауэрлата, колоннам, углам · ПКМ по отрезку в «Выборе» — длина, удалить';
  }
  if (tool === 'column') {
    return 'Клик — поставить колонну (прилипает к углам и осям стен) · в стене блоки под колонну вырезаются · в «Выборе» колонну можно тянуть, ПКМ — размеры';
  }
  if (tool === 'collector') return 'Клик — поставить коллектор тёплого пола (подводка к петлям считается от него)';
  if (tool === 'ruler') {
    return drawing
      ? 'Клик — вторая точка · Shift — под любым углом · Esc / ПКМ — убрать замер'
      : 'Клик — начало замера · прилипает к углам и граням стен, плиты, линий · Shift — под любым углом';
  }
  if (tool === 'line') {
    return drawing
      ? 'Клик — следующая точка · Shift — под любым углом · Esc / ПКМ / двойной клик — закончить'
      : 'Клик — начать линию (разметка для себя, в расчёт не входит) · ПКМ по линии в «Выборе» — вид, длина, удалить';
  }
  if (tool === 'slab') {
    return 'Клик — первый угол плиты, второй клик — противоположный угол · прилипает к краю плиты и стенам · Esc / ПКМ — отмена';
  }
  if (tool === 'wall') {
    return drawing
      ? 'Клик — следующая точка · цифры + Enter — точная длина · Esc / ПКМ / двойной клик — закончить'
      : 'Клик — начать стену · потянуть стену / угол / окно — правка · ПКМ — параметры · колесо — масштаб · средняя кнопка — сдвиг';
  }
  if (tool === 'window' || tool === 'door') {
    return 'Наведите на стену и кликните — проём встанет по центру курсора · ПКМ по проёму — параметры';
  }
  return 'Тяните стену — двигается, за угол или конец — растягивается · окна и двери тянутся вдоль стены · ПКМ — параметры · Delete — удалить';
}

function wallDir(w: Wall) {
  const len = axisLength(w);
  return { len, dir: { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len } };
}

function findPlacement(raw: Point, walls: Wall[], width: number, scale: number) {
  const step = Math.max(10, niceStep(6 / scale));
  let best: { wallId: number; offset: number } | null = null;
  let bestD = Infinity;
  for (const w of walls) {
    const { len, dir } = wallDir(w);
    if (len < 1) continue;
    const rx = raw.x - w.a.x;
    const ry = raw.y - w.a.y;
    const t = rx * dir.x + ry * dir.y;
    const d = Math.abs(rx * dir.y - ry * dir.x);
    if (t < 0 || t > len || d > w.block.thickness / 2 + 10 / scale || d >= bestD) continue;
    bestD = d;
    const offset = Math.round((t - width / 2) / step) * step;
    best = { wallId: w.id, offset: Math.min(Math.max(offset, 0), Math.max(0, len - width)) };
  }
  return best;
}

function OpeningSymbol(props: {
  op: Opening;
  wall: Wall;
  S: (p: Point) => Point;
  scale: number;
  selected: boolean;
  ghost?: boolean;
}) {
  const { op, wall, S, selected, ghost } = props;
  const { dir } = wallDir(wall);
  const n = { x: -dir.y, y: dir.x };
  const h = wall.block.thickness / 2;
  const at = (along: number, across: number) =>
    S({ x: wall.a.x + dir.x * along + n.x * across, y: wall.a.y + dir.y * along + n.y * across });
  const x0 = op.offset;
  const x1 = op.offset + op.width;
  const poly = [at(x0, h + 1), at(x1, h + 1), at(x1, -h - 1), at(x0, -h - 1)].map((p) => `${p.x},${p.y}`).join(' ');
  const cls = `opening ${op.kind}${selected ? ' selected' : ''}${ghost ? ' ghost' : ''}`;

  if (op.kind === 'window') {
    const g1a = at(x0, h / 4);
    const g1b = at(x1, h / 4);
    const g2a = at(x0, -h / 4);
    const g2b = at(x1, -h / 4);
    return (
      <g data-opening={ghost ? undefined : op.id} className={cls}>
        <polygon points={poly} />
        <line x1={g1a.x} y1={g1a.y} x2={g1b.x} y2={g1b.y} />
        <line x1={g2a.x} y1={g2a.y} x2={g2b.x} y2={g2b.y} />
      </g>
    );
  }
  // дверь: полотно и дуга открывания на сторону +n
  const hinge = at(x0, h);
  const leafEnd = at(x0, h + op.width);
  const arcStart = at(x1, h);
  const r = op.width * props.scale;
  return (
    <g data-opening={ghost ? undefined : op.id} className={cls}>
      <polygon points={poly} />
      <line x1={hinge.x} y1={hinge.y} x2={leafEnd.x} y2={leafEnd.y} className="leaf" />
      <path d={`M${arcStart.x},${arcStart.y} A${r},${r} 0 0 1 ${leafEnd.x},${leafEnd.y}`} className="swing" />
    </g>
  );
}

/** Размеры от проёма до концов стены (по оси) — на внутренней стороне. */
function OpeningDims(props: { op: Opening; wall: Wall; S: (p: Point) => Point; scale: number; side: number }) {
  const { op, wall, S, scale, side } = props;
  const { len, dir } = wallDir(wall);
  const p = (t: number) => S({ x: wall.a.x + dir.x * t, y: wall.a.y + dir.y * t });
  // снаружи, дальше размера стены по оси
  const off = side * ((wall.block.thickness / 2) * scale + 34);
  const right = len - op.offset - op.width;
  return (
    <g>
      {op.offset > 1 && <Dimension a={p(0)} b={p(op.offset)} offset={off} text={String(Math.round(op.offset))} muted={false} accent />}
      <Dimension a={p(op.offset)} b={p(op.offset + op.width)} offset={off} text={String(Math.round(op.width))} muted={false} accent />
      {right > 1 && <Dimension a={p(op.offset + op.width)} b={p(len)} offset={off} text={String(Math.round(right))} muted={false} accent />}
    </g>
  );
}

function computeSnap(raw: Point, walls: Wall[], start: Point | null, scale: number, magnet: MagnetBlock | null = null): Snap {
  const tol = SNAP_PX / scale;
  const step = niceStep(8 / scale);

  let best: Point | null = null;
  let bestD = tol;
  for (const w of walls) {
    for (const p of [w.a, w.b]) {
      // во время рисования — только точки на одной горизонтали/вертикали с началом
      if (start && Math.abs(p.x - start.x) > 0.5 && Math.abs(p.y - start.y) > 0.5) continue;
      const d = dist(raw, p);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  if (best) return { pt: { ...best }, kind: 'endpoint' };

  if (start) {
    // Ортогональный режим: двигается одна координата, вторая фиксирована от начала отрезка.
    const horiz = Math.abs(raw.x - start.x) >= Math.abs(raw.y - start.y);
    const free = horiz ? raw.x : raw.y;
    const origin = horiz ? start.x : start.y;
    const fixed = horiz ? start.y : start.x;
    let value = origin + Math.round((free - origin) / step) * step;
    let kind: SnapKind = 'grid';
    if (magnet) {
      // длина по оси — такая, чтобы наружный размер укладывался целыми и половинками
      const d = free - origin;
      value = origin + Math.sign(d || 1) * magnetAxisLength(d, magnet).length;
      kind = 'magnet';
    }
    let bestC = tol;
    const cand = (v: number, k: SnapKind) => {
      const d = Math.abs(v - free);
      if (d < bestC) {
        bestC = d;
        value = v;
        kind = k;
      }
    };
    for (const w of walls) {
      const o = orientation(w);
      if (horiz && o === 'v' && fixed >= Math.min(w.a.y, w.b.y) && fixed <= Math.max(w.a.y, w.b.y)) cand(w.a.x, 'axis');
      if (!horiz && o === 'h' && fixed >= Math.min(w.a.x, w.b.x) && fixed <= Math.max(w.a.x, w.b.x)) cand(w.a.y, 'axis');
    }
    if (!magnet) for (const w of walls) for (const p of [w.a, w.b]) cand(horiz ? p.x : p.y, 'align');
    return { pt: horiz ? { x: value, y: fixed } : { x: fixed, y: value }, kind };
  }

  // Начало стены: прилипание к оси существующей стены (для Т-примыкания).
  let axisPt: Point | null = null;
  let axisD = tol;
  for (const w of walls) {
    const o = orientation(w);
    if (o === 'h') {
      const x = Math.min(Math.max(Math.round(raw.x / step) * step, Math.min(w.a.x, w.b.x)), Math.max(w.a.x, w.b.x));
      const d = Math.abs(raw.y - w.a.y) + Math.max(0, Math.abs(raw.x - x) - step);
      if (Math.abs(raw.y - w.a.y) < axisD && d < tol * 2) {
        axisD = Math.abs(raw.y - w.a.y);
        axisPt = { x, y: w.a.y };
      }
    } else if (o === 'v') {
      const y = Math.min(Math.max(Math.round(raw.y / step) * step, Math.min(w.a.y, w.b.y)), Math.max(w.a.y, w.b.y));
      const d = Math.abs(raw.x - w.a.x) + Math.max(0, Math.abs(raw.y - y) - step);
      if (Math.abs(raw.x - w.a.x) < axisD && d < tol * 2) {
        axisD = Math.abs(raw.x - w.a.x);
        axisPt = { x: w.a.x, y };
      }
    }
  }
  if (axisPt) return { pt: axisPt, kind: 'axis' };
  return { pt: { x: Math.round(raw.x / step) * step, y: Math.round(raw.y / step) * step }, kind: 'grid' };
}

function Grid({ view, w, h }: { view: View; w: number; h: number }) {
  const minor = niceStep(12 / view.scale);
  const major = minor * 10;
  const x0 = -view.ox / view.scale;
  const x1 = (w - view.ox) / view.scale;
  const y0 = -view.oy / view.scale;
  const y1 = (h - view.oy) / view.scale;

  const lines = (step: number) => {
    let d = '';
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
      const sx = x * view.scale + view.ox;
      d += `M${sx},0V${h}`;
    }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
      const sy = y * view.scale + view.oy;
      d += `M0,${sy}H${w}`;
    }
    return d;
  };

  return (
    <g>
      <path d={lines(minor)} className="grid-minor" />
      <path d={lines(major)} className="grid-major" />
    </g>
  );
}

function Dimension(props: {
  a: Point;
  b: Point;
  offset: number;
  text: string;
  muted: boolean;
  accent?: boolean;
  inner?: boolean;
}) {
  const { a, b, offset, text, muted, accent, inner } = props;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 24) return null;
  const dx = (b.x - a.x) / len;
  const dy = (b.y - a.y) / len;
  const n = { x: -dy, y: dx };
  const mx = (a.x + b.x) / 2 + n.x * offset;
  const my = (a.y + b.y) / 2 + n.y * offset;
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
  const cls = `dim${muted ? ' muted' : ''}${accent ? ' accent' : ''}${inner ? ' inner' : ''}`;
  if (!accent) {
    return (
      <text x={mx} y={my} transform={`rotate(${angle} ${mx} ${my})`} className={cls}>
        {text}
      </text>
    );
  }
  // размерная линия с засечками
  const off = (p: Point, k: number) => ({ x: p.x + n.x * k, y: p.y + n.y * k });
  const la = off(a, offset * 0.55);
  const lb = off(b, offset * 0.55);
  return (
    <g>
      <line x1={la.x} y1={la.y} x2={lb.x} y2={lb.y} className="dim-line" />
      <line x1={la.x - n.x * 4} y1={la.y - n.y * 4} x2={la.x + n.x * 4} y2={la.y + n.y * 4} className="dim-line" />
      <line x1={lb.x - n.x * 4} y1={lb.y - n.y * 4} x2={lb.x + n.x * 4} y2={lb.y + n.y * 4} className="dim-line" />
      <text x={mx} y={my} transform={`rotate(${angle} ${mx} ${my})`} className={cls}>
        {text}
      </text>
    </g>
  );
}

function Preview(props: {
  a: Point;
  b: Point;
  thickness: number;
  S: (p: Point) => Point;
  scale: number;
  text: string;
}) {
  const { a, b, thickness, S, scale, text } = props;
  const len = dist(a, b);
  const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const corners = wallCorners({ origin: a, dir, length: len, thickness })
    .map(S)
    .map((p) => `${p.x},${p.y}`)
    .join(' ');
  const sa = S(a);
  const sb = S(b);
  return (
    <g>
      <polygon points={corners} className="wall-preview" />
      <line x1={sa.x} y1={sa.y} x2={sb.x} y2={sb.y} className="wall-axis preview" />
      <Dimension a={sa} b={sb} offset={(thickness / 2) * scale + 14} text={text} muted={false} />
    </g>
  );
}

function SnapMarker({ p, kind }: { p: Point; kind: SnapKind }) {
  if (kind === 'magnet') return <circle cx={p.x} cy={p.y} r={6} className="snap snap-magnet" />;
  if (kind === 'endpoint') return <rect x={p.x - 6} y={p.y - 6} width={12} height={12} className="snap snap-strong" />;
  if (kind === 'axis')
    return <path d={`M${p.x},${p.y - 7}L${p.x + 7},${p.y}L${p.x},${p.y + 7}L${p.x - 7},${p.y}Z`} className="snap snap-strong" />;
  if (kind === 'align')
    return <path d={`M${p.x - 8},${p.y}H${p.x + 8}M${p.x},${p.y - 8}V${p.y + 8}`} className="snap snap-line" />;
  return <circle cx={p.x} cy={p.y} r={3} className="snap snap-dot" />;
}
