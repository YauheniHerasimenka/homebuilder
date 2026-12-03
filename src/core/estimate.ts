import { planCuts, type CutNeed } from './cutting';
import { computeWallGeometry, orientation, rowSpan, type WallGeometry } from './geometry';
import { gridPieces, layoutWall, MIN_STRIP, rowPhase, type Rect, type RowSpan, type WallLayout } from './layout';
import { openingName, openingRect } from './openings';
import { columnInWall } from './columns';
import type { BlockSize, Column, LayoutSettings, Material, Opening, OpeningKind, PlacedBlock, Wall, WallRole } from './types';
import { autoRoles, resolveRole } from './wallRoles';

export interface ProjectInput {
  walls: Wall[];
  openings: Opening[];
  /** Высота кладки, мм */
  height: number;
  /** Чистый пол выше низа кладки на, мм */
  floorOffset: number;
  /** Низ дверей в наружных стенах от низа кладки, мм: 0 — до плиты (по умолчанию), иначе под порогом кладка.
   *  Во внутренних стенах двери всегда до плиты — через проём проходит стяжка. */
  doorBottom?: number;
  /** Армопояс поверх кладки */
  ring?: RingGeometrySettings;
  /** Колонны — в стенах под них вырезается кладка */
  columns?: Column[];
}

export type RingKind = 'u' | 'monolith';

export interface RingGeometrySettings {
  enabled: boolean;
  kind: RingKind;
  /** Высота монолитного армопояса, мм (для U-блоков — высота U-блока = высота блока стены) */
  height: number;
}

export interface RingResult {
  wallId: number;
  kind: RingKind;
  /** В координатах кладки стены: y0 — над верхним швом кладки */
  rect: Rect;
}

export interface BlockGroupSummary {
  key: string;
  label: string;
  material: Material;
  block: BlockSize;
  pieces: number;
  whole: number;
  cutFromNew: number;
  cutFromOffcut: number;
  /** Новых блоков, распиленных на доборы */
  stockForCuts: number;
  /** Нужно без запаса */
  needed: number;
  /** Купить с запасом */
  toBuy: number;
  toBuyVolumeM3: number;
  netVolumeM3: number;
  wastePct: number;
}

export interface WallResult {
  wallId: number;
  /** Тип стены с учётом автоопределения */
  role: WallRole;
  autoRole: WallRole;
  axisLength: number;
  length: number;
  /** Длина кладки в чётных и нечётных рядах (в углах с перевязкой они разные) */
  rowLengths: [number, number];
  rows: number;
  topRowHeight: number;
  pieces: number;
  layout: WallLayout;
}

export interface OpeningResult {
  id: number;
  wallId: number;
  kind: OpeningKind;
  /** Проём в координатах кладки стены (обрезан по стене) */
  rect: Rect;
  /** Зона перемычки из U-блоков; null — проём доходит до верха стены */
  lintel: Rect | null;
}

export interface ProjectTotals {
  toBuyVolumeM3: number;
  netVolumeM3: number;
  pieces: number;
  maxRows: number;
  /** Гибкие связи (анкеры) в примыканиях без перевязки, шт */
  anchors: number;
  glueKg: number;
  glueBags: number;
  windows: number;
  doors: number;
  openingsAreaM2: number;
}

export interface ProjectEstimate {
  geometry: Map<number, WallGeometry>;
  walls: WallResult[];
  openings: OpeningResult[];
  /** Перемычки по стенам (соседние уже объединены) */
  lintels: { wallId: number; rect: Rect }[];
  /** Армопояс по стенам */
  rings: RingResult[];
  blocks: PlacedBlock[];
  groups: BlockGroupSummary[];
  totals: ProjectTotals;
  warnings: string[];
}

const EPS = 0.5;

export const blockKey = (b: BlockSize) => `${b.length}×${b.height}×${b.thickness}`;

interface Group {
  material: Material;
  block: BlockSize;
  wholeIds: number[];
  needs: CutNeed[];
  pieceVolume: number;
}

const overlaps = (a: Rect, b: Rect) =>
  a.x0 < b.x1 - EPS && b.x0 < a.x1 - EPS && a.y0 < b.y1 - EPS && b.y0 < a.y1 - EPS;

export function estimateProject(p: ProjectInput, s: LayoutSettings): ProjectEstimate {
  // Типы стен определяем по контуру дома, затем считаем стыки с их учётом (перегородки — без перевязки)
  const auto = autoRoles(p.walls, computeWallGeometry(p.walls));
  const roleMap = new Map(p.walls.map((w) => [w.id, resolveRole(w, auto)]));
  const geometry = computeWallGeometry(p.walls, roleMap);
  let anchors = 0;
  const blocks: PlacedBlock[] = [];
  const walls: WallResult[] = [];
  const openings: OpeningResult[] = [];
  const lintelsOut: { wallId: number; rect: Rect }[] = [];
  const ringsOut: RingResult[] = [];
  const groups = new Map<string, Group>();
  const warnings: string[] = [];
  let jointArea = 0;

  const addPiece = (
    material: Material,
    block: BlockSize,
    wallId: number,
    row: number,
    x: number,
    y: number,
    length: number,
    height: number,
  ) => {
    const key = `${material}:${blockKey(block)}`;
    let grp = groups.get(key);
    if (!grp) {
      grp = { material, block, wholeIds: [], needs: [], pieceVolume: 0 };
      groups.set(key, grp);
    }
    const id = blocks.length;
    blocks.push({ id, wallId, row, x, y, length, height, thickness: block.thickness, kind: 'whole', material, stock: -1 });
    if (length >= block.length - EPS && height >= block.height - EPS) grp.wholeIds.push(id);
    else grp.needs.push({ id, length, height });
    grp.pieceVolume += length * height * block.thickness;
  };

  // Перегородки (без армопояса) доводим до верха армопояса несущих стен
  const ringWall = p.walls.find((w) => roleMap.get(w.id) !== 'partition');
  const ringTop =
    p.ring?.enabled && ringWall
      ? p.height + s.joint + (p.ring.kind === 'u' ? ringWall.block.height : p.ring.height)
      : p.height;

  for (const w of p.walls) {
    const g = geometry.get(w.id);
    if (!g || g.length < 1) continue;
    const { length: L, height: H, thickness: T } = w.block;
    /** Высота кладки этой стены */
    const wallH = roleMap.get(w.id) === 'partition' ? ringTop : p.height;
    const pitchH = H + s.joint;

    /** Кладка ряда: в углах с перевязкой ряд начинается целым блоком от угла, иначе — смещение рядов */
    const spanOf = (r: number, blockLen = L): RowSpan => {
      const sp = rowSpan(g, r);
      const phase = sp.alignStart
        ? sp.x0
        : sp.alignEnd
          ? sp.x1 - blockLen
          : sp.x0 + (r % 2 === 0 || blockLen !== L ? 0 : rowPhase(s.bondOffset, L));
      return { x0: sp.x0, x1: sp.x1, phase };
    };

    // Проёмы этой стены
    const opRects: { op: Opening; rect: Rect }[] = [];
    for (const op of p.openings.filter((o) => o.wallId === w.id)) {
      const raw = openingRect(op, g, p.floorOffset, roleMap.get(w.id) === 'exterior' ? (p.doorBottom ?? 0) : 0);
      if (raw.x0 < -EPS || raw.x1 > g.length + EPS) {
        warnings.push(`${openingName(op)} выходит за кладку стены ${w.id} (заходит в угол или примыкание).`);
      }
      const rect = {
        x0: Math.max(0, raw.x0),
        x1: Math.min(g.length, raw.x1),
        y0: Math.max(0, raw.y0),
        y1: Math.min(wallH, raw.y1),
      };
      if (rect.x1 - rect.x0 > EPS && rect.y1 - rect.y0 > EPS) opRects.push({ op, rect });
    }
    for (let i = 0; i < opRects.length; i++) {
      for (let j = i + 1; j < opRects.length; j++) {
        if (overlaps(opRects[i].rect, opRects[j].rect)) {
          warnings.push(`${openingName(opRects[i].op)} и ${openingName(opRects[j].op)} пересекаются.`);
        }
      }
    }

    // Перемычки из U-блоков над проёмами
    const lintels: Rect[] = [];
    for (const { op, rect } of opRects) {
      let lintel: Rect | null = null;
      if (rect.y1 >= wallH - EPS) {
        warnings.push(`${openingName(op)} доходит до верха стены — перемычкой будет армопояс.`);
      } else {
        const lx0 = rect.x0 - s.lintelBearing;
        const lx1 = rect.x1 + s.lintelBearing;
        if (lx0 < -EPS || lx1 > g.length + EPS) {
          warnings.push(`${openingName(op)}: опирание перемычки меньше ${s.lintelBearing} мм — проём близко к краю стены.`);
        }
        lintel = { x0: Math.max(0, lx0), x1: Math.min(g.length, lx1), y0: rect.y1, y1: Math.min(rect.y1 + H, wallH) };
        if (lintel.y1 - lintel.y0 < H - EPS) {
          warnings.push(`${openingName(op)}: над проёмом меньше ряда до верха стены — перемычка подрезана по высоте.`);
        }
        lintels.push(lintel);
      }
      openings.push({ id: op.id, wallId: w.id, kind: op.kind, rect, lintel });
    }
    const mergedLintels = mergeLintels(lintels, w.id, warnings);
    for (const rect of mergedLintels) lintelsOut.push({ wallId: w.id, rect });

    const layout = layoutWall(
      { length: g.length, height: wallH, block: w.block },
      s,
      [
        ...opRects.map((o) => o.rect),
        ...mergedLintels,
        ...(p.columns ?? []).flatMap((c) => {
          const r = columnInWall(c, g, Math.min(c.height ?? wallH, wallH));
          return r ? [r] : [];
        }),
      ],
      spanOf,
    );

    let tiny = 0;
    for (const row of layout.rows) {
      for (const piece of row.pieces) {
        addPiece('block', w.block, w.id, row.index, piece.x, piece.y, piece.length, piece.height);
        if (piece.y > EPS) jointArea += piece.length * T;
        if (piece.length < s.minPiece - EPS) tiny++;
      }
      jointArea += Math.max(0, row.pieces.length - row.bands) * row.height * T;
    }

    const uBlock: BlockSize = { length: s.uBlockLength, height: H, thickness: T };
    for (const l of mergedLintels) {
      const pcs = gridPieces(l.x0, l.x1, l.x0, uBlock.length, s.joint, s.minPiece);
      const row = Math.floor(l.y0 / pitchH);
      for (const pc of pcs) {
        addPiece('u', uBlock, w.id, row, pc.x, l.y0, pc.length, l.y1 - l.y0);
        jointArea += pc.length * T;
      }
      jointArea += Math.max(0, pcs.length - 1) * (l.y1 - l.y0) * T;
    }

    // Армопояс поверх кладки (на несущих стенах)
    const ring = p.ring;
    const role = roleMap.get(w.id)!;
    if (ring?.enabled && role !== 'partition') {
      const y0 = p.height + s.joint;
      const rh = ring.kind === 'u' ? H : ring.height;
      // ряд армопояса тоже чередуется в углах
      const sp = spanOf(layout.rows.length, uBlock.length);
      const rect = { x0: sp.x0, x1: sp.x1, y0, y1: y0 + rh };
      ringsOut.push({ wallId: w.id, kind: ring.kind, rect });
      if (ring.kind === 'u') {
        const pcs = gridPieces(sp.x0, sp.x1, sp.phase, uBlock.length, s.joint, s.minPiece);
        for (const pc of pcs) {
          addPiece('u', uBlock, w.id, layout.rows.length, pc.x, y0, pc.length, rh);
          jointArea += pc.length * T;
        }
        jointArea += Math.max(0, pcs.length - 1) * rh * T;
      }
    }

    if (tiny) warnings.push(`Стена ${w.id}: ${tiny} добор(ов) короче ${s.minPiece} мм — узкий простенок или короткая стена.`);
    if (layout.thinStrips) {
      warnings.push(
        `Стена ${w.id}: есть полосы кладки тоньше ${MIN_STRIP} мм (у верха стены или над/под проёмами) — блоки там не считаются. ` +
          `Лучше подогнать низ/верх проёмов под ряды.`,
      );
    }
    if (orientation(w) === 'other') warnings.push(`Стена ${w.id} не горизонтальная/вертикальная — стыки с ней пока не считаются.`);

    const rows = layout.rows.length;
    // Примыкания без перевязки — гибкие связи через ряд
    const abutEnds = (g.startKind === 'abut' ? 1 : 0) + (g.endKind === 'abut' ? 1 : 0);
    anchors += abutEnds * Math.ceil(rows / 2);
    walls.push({
      wallId: w.id,
      role,
      autoRole: auto.get(w.id) ?? 'exterior',
      axisLength: g.axisLength,
      length: g.length,
      rowLengths: [0, 1].map((r) => {
        const sp = rowSpan(g, r);
        return sp.x1 - sp.x0;
      }) as [number, number],
      rows,
      topRowHeight: rows ? layout.rows[rows - 1].height : 0,
      pieces: layout.rows.reduce((n, r) => n + r.pieces.length, 0),
      layout,
    });
  }

  for (const op of p.openings) {
    if (!geometry.has(op.wallId)) warnings.push(`${openingName(op)} стоит на удалённой стене.`);
  }

  // Номера покупных блоков сквозные; обрезки переиспользуются только внутри одного типоразмера.
  let stock = 0;
  const groupSummaries: BlockGroupSummary[] = [];
  for (const [key, grp] of groups) {
    for (const id of grp.wholeIds) blocks[id].stock = stock++;
    const plan = planCuts(grp.needs, grp.block, s.minPiece, stock);
    stock += plan.stockUsed;
    let cutFromNew = 0;
    let cutFromOffcut = 0;
    for (const n of grp.needs) {
      const a = plan.assignments.get(n.id)!;
      blocks[n.id].stock = a.stock;
      blocks[n.id].kind = a.fromOffcut ? 'cut-offcut' : 'cut-new';
      if (a.fromOffcut) cutFromOffcut++;
      else cutFromNew++;
    }
    const bv = grp.block.length * grp.block.height * grp.block.thickness;
    const needed = grp.wholeIds.length + plan.stockUsed;
    const toBuy = Math.ceil(needed * (1 + s.reservePct / 100));
    groupSummaries.push({
      key,
      label: `${grp.material === 'u' ? 'U-блок' : 'Блок'} ${blockKey(grp.block)}`,
      material: grp.material,
      block: grp.block,
      pieces: grp.wholeIds.length + grp.needs.length,
      whole: grp.wholeIds.length,
      cutFromNew,
      cutFromOffcut,
      stockForCuts: plan.stockUsed,
      needed,
      toBuy,
      toBuyVolumeM3: (toBuy * bv) / 1e9,
      netVolumeM3: grp.pieceVolume / 1e9,
      wastePct: needed ? (1 - grp.pieceVolume / (needed * bv)) * 100 : 0,
    });
  }
  groupSummaries.sort((a, b) => (a.material === b.material ? 0 : a.material === 'block' ? -1 : 1));

  warnings.unshift(...settingsWarnings(p, s, groupSummaries.filter((g) => g.material === 'block').map((g) => g.block)));

  const glueKg = (jointArea / 1e6) * s.joint * s.glueKgPerM2PerMm;
  return {
    geometry,
    walls,
    openings,
    lintels: lintelsOut,
    rings: ringsOut,
    blocks,
    groups: groupSummaries,
    totals: {
      toBuyVolumeM3: groupSummaries.reduce((a, g) => a + g.toBuyVolumeM3, 0),
      netVolumeM3: groupSummaries.reduce((a, g) => a + g.netVolumeM3, 0),
      pieces: blocks.length,
      anchors,
      maxRows: Math.max(0, ...walls.map((w) => w.rows), ...blocks.map((b) => b.row + 1)),
      glueKg,
      glueBags: Math.ceil(glueKg / s.glueBagKg),
      windows: openings.filter((o) => o.kind === 'window').length,
      doors: openings.filter((o) => o.kind === 'door').length,
      openingsAreaM2: openings.reduce((a, o) => a + (o.rect.x1 - o.rect.x0) * (o.rect.y1 - o.rect.y0), 0) / 1e6,
    },
    warnings,
  };
}

/** Перемычки соседних проёмов с общим верхом, которые перекрываются, объединяются в одну. */
function mergeLintels(lintels: Rect[], wallId: number, warnings: string[]): Rect[] {
  const sorted = [...lintels].sort((a, b) => a.x0 - b.x0);
  const out: Rect[] = [];
  for (const l of sorted) {
    const prev = out.find((o) => o.x0 < l.x1 - EPS && l.x0 < o.x1 - EPS && o.y0 < l.y1 - EPS && l.y0 < o.y1 - EPS);
    if (!prev) {
      out.push({ ...l });
    } else if (Math.abs(prev.y0 - l.y0) < EPS && Math.abs(prev.y1 - l.y1) < EPS) {
      prev.x1 = Math.max(prev.x1, l.x1);
    } else {
      warnings.push(`Стена ${wallId}: перемычки соседних проёмов на разной высоте пересекаются — выровняйте верх проёмов.`);
      out.push({ ...l });
    }
  }
  return out;
}

function settingsWarnings(p: ProjectInput, s: LayoutSettings, blocks: BlockSize[]): string[] {
  const w: string[] = [];
  if (!blocks.length) return w;
  const lengths = [...new Set(blocks.map((b) => b.length))];
  const heights = [...new Set(blocks.map((b) => b.height))];

  const minBond = Math.max(100, ...heights.map((h) => Math.ceil(0.4 * h)));
  if (s.bondOffset < minBond) {
    w.push(`Перевязка ${s.bondOffset} мм меньше рекомендуемой (не менее ${minBond} мм).`);
  }
  const shortest = Math.min(...lengths);
  if (s.bondOffset >= shortest) {
    w.push(`Смещение рядов должно быть меньше длины блока (${shortest} мм).`);
  }

  for (const H of heights) {
    const pitch = H + s.joint;
    const n = Math.floor((p.height + s.joint) / pitch);
    const exact = n * H + (n - 1) * s.joint;
    const top = p.height - n * pitch;
    if (top > EPS) {
      const upper = (n + 1) * H + n * s.joint;
      w.push(
        `Блоки высотой ${H}: верхний ряд подрезан до ${Math.round(top)} мм. ` +
          `Высота без подрезки: ${exact} мм (${n} р.) или ${upper} мм (${n + 1} р.).`,
      );
    }
  }
  return w;
}
