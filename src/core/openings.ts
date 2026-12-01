import type { WallGeometry } from './geometry';
import type { Rect } from './layout';
import type { Opening } from './types';

export const MIN_OPENING = 300;

export const openingName = (o: Pick<Opening, 'kind' | 'id'>) => `${o.kind === 'window' ? 'Окно' : 'Дверь'} ${o.id}`;

/** Проём в координатах кладки стены (x — от эффективного начала стены, y — от низа кладки). */
export function openingRect(op: Opening, g: WallGeometry, floorOffset: number): Rect {
  const x0 = g.extStart + op.offset;
  if (op.kind === 'door') return { x0, x1: x0 + op.width, y0: 0, y1: floorOffset + op.height };
  const y0 = floorOffset + op.sill;
  return { x0, x1: x0 + op.width, y0, y1: y0 + op.height };
}

export interface OpeningLimits {
  axisLength: number;
  wallHeight: number;
  floorOffset: number;
  /** Шаг рядов (высота блока + шов) — для прилипания краёв к рядам; не задан — без прилипания */
  rowPitch?: number;
  joint?: number;
}

/** Расстояние, с которого край проёма прилипает к шву ряда, мм */
const MAGNET = 40;

/** Ближайший низ ряда (k·шаг) и верх ряда (k·шаг − шов) в координатах кладки. */
function rowLines(lim: OpeningLimits) {
  const P = lim.rowPitch ?? 0;
  const j = lim.joint ?? 0;
  return {
    bottom: (y: number) => Math.round(y / P) * P,
    top: (y: number) => Math.round((y + j) / P) * P - j,
  };
}

/** Подогнать низ и верх проёма под швы рядов (чтобы не было тонких подрезок). */
export function alignToRows(op: Opening, lim: OpeningLimits): Opening {
  if (!lim.rowPitch) return op;
  const f = lim.floorOffset;
  const { bottom, top } = rowLines(lim);
  if (op.kind === 'door') {
    const y1 = Math.max(top(f + op.height), lim.rowPitch - (lim.joint ?? 0));
    return clampOpening({ ...op, height: y1 - f }, lim);
  }
  const y0 = bottom(f + op.sill);
  let y1 = top(f + op.sill + op.height);
  if (y1 - y0 < MIN_OPENING) y1 += lim.rowPitch;
  return clampOpening({ ...op, sill: y0 - f, height: y1 - y0 }, lim);
}

function magnet(op: Opening, mode: DragMode, lim: OpeningLimits): Opening {
  if (!lim.rowPitch) return op;
  const f = lim.floorOffset;
  const { bottom, top } = rowLines(lim);
  if (op.kind === 'door') {
    if (mode !== 'top') return op;
    const y1 = f + op.height;
    const t = top(y1);
    return Math.abs(t - y1) <= MAGNET ? { ...op, height: t - f } : op;
  }
  const y0 = f + op.sill;
  const y1 = y0 + op.height;
  const db = bottom(y0) - y0;
  const dt = top(y1) - y1;
  if (mode === 'move') {
    const d = Math.abs(db) <= Math.abs(dt) ? db : dt;
    return Math.abs(d) <= MAGNET ? { ...op, sill: op.sill + d } : op;
  }
  if (mode === 'bottom' && Math.abs(db) <= MAGNET) return { ...op, sill: op.sill + db, height: op.height - db };
  if (mode === 'top' && Math.abs(dt) <= MAGNET) return { ...op, height: op.height + dt };
  return op;
}

/** Вписать проём в стену: по длине — в ось стены, по высоте — в кладку. */
export function clampOpening(op: Opening, lim: OpeningLimits): Opening {
  const width = Math.max(MIN_OPENING, Math.min(op.width, lim.axisLength));
  const offset = Math.min(Math.max(op.offset, 0), Math.max(0, lim.axisLength - width));
  const maxTop = lim.wallHeight - lim.floorOffset; // верх кладки от чистого пола
  if (op.kind === 'door') {
    return { ...op, width, offset, height: Math.max(MIN_OPENING, Math.min(op.height, maxTop)) };
  }
  const minSill = -lim.floorOffset;
  const height = Math.max(MIN_OPENING, Math.min(op.height, maxTop - minSill));
  const sill = Math.min(Math.max(op.sill, minSill), maxTop - height);
  return { ...op, width, offset, height, sill };
}

export type DragMode = 'move' | 'left' | 'right' | 'top' | 'bottom';

const snap10 = (v: number) => Math.round(v / 10) * 10;

/**
 * Перетаскивание проёма: du — сдвиг вдоль оси стены (от a к b), dv — вверх, мм.
 * left/right/top/bottom тянут соответствующий край, противоположный остаётся на месте.
 */
export function applyDrag(op: Opening, mode: DragMode, du: number, dv: number, lim: OpeningLimits): Opening {
  const right = op.offset + op.width;
  const minSill = -lim.floorOffset;
  const maxTop = lim.wallHeight - lim.floorOffset;
  let next: Opening = op;

  switch (mode) {
    case 'move':
      next = { ...op, offset: snap10(op.offset + du), sill: op.kind === 'window' ? snap10(op.sill + dv) : op.sill };
      break;
    case 'left': {
      const offset = Math.min(Math.max(snap10(op.offset + du), 0), right - MIN_OPENING);
      next = { ...op, offset, width: right - offset };
      break;
    }
    case 'right':
      next = { ...op, width: Math.min(Math.max(snap10(op.width + du), MIN_OPENING), lim.axisLength - op.offset) };
      break;
    case 'top': {
      const bottom = op.kind === 'window' ? op.sill : 0;
      next = { ...op, height: Math.min(Math.max(snap10(op.height + dv), MIN_OPENING), maxTop - bottom) };
      break;
    }
    case 'bottom': {
      if (op.kind !== 'window') return op;
      const top = op.sill + op.height;
      const sill = Math.min(Math.max(snap10(op.sill + dv), minSill), top - MIN_OPENING);
      next = { ...op, sill, height: top - sill };
      break;
    }
  }
  return clampOpening(magnet(next, mode, lim), lim);
}
