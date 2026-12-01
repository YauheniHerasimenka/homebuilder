import { houseFootprint } from './foundation';
import type { WallGeometry } from './geometry';
import type { Wall, WallRole } from './types';

export const ROLE_LABELS: Record<WallRole, string> = {
  exterior: 'Наружная',
  bearing: 'Внутренняя несущая',
  partition: 'Перегородка',
};

/**
 * Автоопределение: стена наружная, если хотя бы одна её грань смотрит наружу дома
 * (точки сразу за гранью не попадают в пятно дома). Остальные — перегородки.
 */
export function autoRoles(walls: Wall[], geometry: Map<number, WallGeometry>): Map<number, WallRole> {
  const { rects } = houseFootprint(walls, geometry);
  const inside = (x: number, y: number) => rects.some((r) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1);
  const out = new Map<number, WallRole>();
  for (const w of walls) {
    const g = geometry.get(w.id);
    if (!g) continue;
    const n = { x: -g.dir.y, y: g.dir.x };
    const off = g.thickness / 2 + 5;
    let exterior = false;
    for (let k = 1; k <= 9 && !exterior; k++) {
      const t = (g.length * k) / 10;
      const px = g.origin.x + g.dir.x * t;
      const py = g.origin.y + g.dir.y * t;
      for (const sgn of [1, -1]) {
        if (!inside(px + n.x * off * sgn, py + n.y * off * sgn)) exterior = true;
      }
    }
    out.set(w.id, exterior ? 'exterior' : 'partition');
  }
  return out;
}

export const resolveRole = (w: Wall, auto: Map<number, WallRole>): WallRole => w.role ?? auto.get(w.id) ?? 'exterior';

/**
 * С какой стороны стены улица: +1 — по нормали (−dir.y, dir.x) от оси a→b, −1 — с противоположной,
 * 0 — с обеих сторон дом (внутренняя стена). Нужна, чтобы ставить размеры наружных стен снаружи.
 */
export function outsideSides(walls: Wall[], geometry: Map<number, WallGeometry>): Map<number, number> {
  const { rects } = houseFootprint(walls, geometry);
  const inside = (x: number, y: number) => rects.some((r) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1);
  const out = new Map<number, number>();
  for (const w of walls) {
    const g = geometry.get(w.id);
    if (!g) continue;
    const n = { x: -g.dir.y, y: g.dir.x };
    const off = g.thickness / 2 + 5;
    let plus = 0;
    let minus = 0;
    for (let k = 1; k <= 9; k++) {
      const t = (g.length * k) / 10;
      const px = g.origin.x + g.dir.x * t;
      const py = g.origin.y + g.dir.y * t;
      if (!inside(px + n.x * off, py + n.y * off)) plus++;
      if (!inside(px - n.x * off, py - n.y * off)) minus++;
    }
    out.set(w.id, plus === 0 && minus === 0 ? 0 : plus >= minus ? 1 : -1);
  }
  return out;
}
