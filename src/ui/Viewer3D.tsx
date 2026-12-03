import { Edges, OrbitControls } from '@react-three/drei';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import type { OpeningResult, RingResult } from '../core/estimate';
import type { FoundationResult, PlanRect } from '../core/foundation';
import type { BaseCourseResult } from '../core/baseCourse';
import type { RebarLine } from '../core/rebar';
import type { WallGeometry } from '../core/geometry';
import { applyDrag, openingName, type DragMode, type OpeningLimits } from '../core/openings';
import type { Opening, PieceKind, PlacedBlock, Point, SceneColors } from '../core/types';
import { PIPE_COLORS } from './PlanEditor';

const MM = 0.001;
/** Визуальный зазор между блоками, мм — чтобы были видны швы */
const GAP = 5;
/** Сколько «клея» добавить к подложке поверх визуального зазора (шов кладки ~2 мм + запас), мм */
const JOINT_FILL = 3;
const SELECT_TINT = new THREE.Color('#4f8fe8');
const ACCENT = '#2f7de1';

export const KIND_COLORS: Record<PieceKind, string> = {
  whole: '#d9d5c9',
  'cut-new': '#e8a05c',
  'cut-offcut': '#7db67a',
};
const U_COLOR = '#a58bd6';

/** Цвета по умолчанию (свои — в проекте, SceneColors) */
export const DEFAULT_COLORS = {
  whole: KIND_COLORS.whole,
  uBlock: U_COLOR,
  foundation: '#a3a7ad',
  cushion: '#d6bf8a',
  waterproof: '#2a2c30',
  mortar: '#b9b4a6',
  insulation: '#9fc6e8',
  screed: '#6f6c66',
  ring: '#9fa4ab',
  column: '#8d9196',
  window: '#7fb8e8',
  door: '#9c6b43',
  mauerlat: '#c9a26b',
};

export const KIND_LABELS: Record<PieceKind, string> = {
  whole: 'целый блок',
  'cut-new': 'добор из нового блока',
  'cut-offcut': 'добор из обрезка',
};

interface Props {
  blocks: PlacedBlock[];
  geometry: Map<number, WallGeometry>;
  openings: OpeningResult[];
  openingData: Map<number, Opening>;
  foundation: FoundationResult | null;
  rebarLines: RebarLine[] | null;
  slabSeeThrough: boolean;
  /** Армирование кладки (y — от низа кладки) */
  masonryLines: RebarLine[] | null;
  rings: RingResult[];
  baseCourse: BaseCourseResult | null;
  /** Пирог пола в комнатах: утеплитель и стяжка от верха плиты, мм */
  floor: { rects: PlanRect[]; insulation: number; screed: number; seeThrough: boolean } | null;
  /** Колонны: прямоугольник на плане и высота от низа кладки, мм */
  columns: { id: number; rect: PlanRect; height: number }[];
  selectedColumnId: number | null;
  onSelectColumn: (id: number) => void;
  onColumnMenu: (id: number, clientX: number, clientY: number) => void;
  /** Трубы тёплого пола: петли и высота оси трубы над верхом плиты, мм */
  pipes: { paths: Point[][][]; y: number } | null;
  /** Насколько армопояс выше кладки, мм */
  ringHeight: number;
  height: number;
  maxRow: number | null;
  selectedWallId: number | null;
  selectedOpeningId: number | null;
  fitToken: number;
  limitsFor: (op: Opening) => OpeningLimits;
  onSelectWall: (id: number) => void;
  onSelectOpening: (id: number) => void;
  onWallMenu: (id: number, clientX: number, clientY: number) => void;
  onOpeningMenu: (id: number, clientX: number, clientY: number) => void;
  onOpeningDrag: (op: Opening) => void;
  onOpeningDragEnd: (op: Opening | null) => void;
  /** ПКМ по фундаменту, гидроизоляции, полу, армопоясу — настройки раздела */
  onObjectMenu: (kind: Object3D, clientX: number, clientY: number) => void;
  /** Мауэрлат: полоса на плане, низ (от низа кладки), слои по высоте */
  mauerlat: {
    rects: PlanRect[];
    segs: { a: Point; b: Point }[];
    width: number;
    y: number;
    layers: number[];
    /** Гидроизоляция под мауэрлатом: толщина и выпуск с каждой стороны, мм (0 — нет) */
    wp: number;
    wpMargin: number;
  } | null;
  /** Свои цвета объектов */
  colors: SceneColors;
  /** Подсвечивать подрезки цветом */
  showCuts: boolean;
  onShowCuts: (v: boolean) => void;
}

/** Точка на стене (вдоль кладки along, высота y) → мир three.js: план (x, y) → (X, Z), высота → Y. */
function wallPoint(g: WallGeometry, along: number, y: number) {
  return { x: (g.origin.x + g.dir.x * along) * MM, y: y * MM, z: (g.origin.y + g.dir.y * along) * MM };
}
const wallRotY = (g: WallGeometry) => Math.atan2(-g.dir.y, g.dir.x);

interface Bounds {
  cx: number;
  cz: number;
  size: number;
  h: number;
}

/** Общие объекты в 3D, у которых меню — настройки раздела */
export type Object3D = 'foundation' | 'baseCourse' | 'screed' | 'ring' | 'mauerlat';

const OBJECT_LABELS: Record<Object3D, string> = {
  foundation: 'Фундаментная плита',
  baseCourse: 'Гидроизоляция и раствор под первым рядом',
  screed: 'Пол: утеплитель и стяжка',
  ring: 'Монолитный армопояс',
  mauerlat: 'Мауэрлат',
};

type Hover =
  | { type: 'block'; b: PlacedBlock }
  | { type: 'opening'; o: OpeningResult }
  | { type: 'object'; kind: Object3D }
  | { type: 'column'; id: number }
  | null;

/** Подсветка при наведении */
const HL = { emissive: ACCENT, emissiveIntensity: 0.35 };
const NO_HL = { emissive: '#000000', emissiveIntensity: 0 };

export function Viewer3D(props: Props) {
  const { blocks, geometry, openings, height, maxRow, fitToken, foundation } = props;
  /** Верх плиты (0 — земля); на нём гидроизоляция и раствор, выше — кладка */
  const slabTop = foundation ? foundation.top : 0;
  const base = slabTop + (props.baseCourse?.height ?? 0);
  const [hover, setHover] = useState<Hover>(null);
  const [dragging, setDragging] = useState(false);

  const visible = useMemo(
    () => (maxRow == null ? blocks : blocks.filter((b) => b.row < maxRow)),
    [blocks, maxRow],
  );
  useEffect(() => {
    if (!dragging) setHover(null);
  }, [visible, dragging]);

  const bounds = useMemo<Bounds>(() => {
    const pts = [...geometry.values()].flatMap((g) => [
      g.origin,
      { x: g.origin.x + g.dir.x * g.length, y: g.origin.y + g.dir.y * g.length },
    ]);
    const top = height + base + props.ringHeight;
    if (!pts.length) return { cx: 0, cz: 0, size: 10, h: top * MM };
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return {
      cx: ((minX + maxX) / 2) * MM,
      cz: ((minY + maxY) / 2) * MM,
      size: Math.max(maxX - minX, maxY - minY, 2000) * MM,
      h: top * MM,
    };
  }, [geometry, height, base, props.ringHeight]);

  const hoverOpening = hover?.type === 'opening' ? props.openingData.get(hover.o.id) : undefined;
  const hl = (k: Object3D) => hover?.type === 'object' && hover.kind === k;
  const pick = {
    onHover: (k: Object3D | null) => !dragging && setHover(k ? { type: 'object', kind: k } : null),
    onMenu: props.onObjectMenu,
  };

  return (
    <div className="viewer">
      <Canvas camera={{ fov: 40, near: 0.05, far: 2000, position: [4, 6, 14] }} dpr={[1, 2]}>
        <hemisphereLight args={['#ffffff', '#9a9a9a', 1.1]} />
        <directionalLight position={[8, 14, 10]} intensity={1.5} />
        <directionalLight position={[-10, 6, -8]} intensity={0.6} />
        {foundation && (
          <Pick kind="foundation" {...pick}>
            <Slab
              f={foundation}
              seeThrough={props.slabSeeThrough || !!props.rebarLines}
              hl={hl('foundation')}
              color={props.colors.foundation ?? DEFAULT_COLORS.foundation}
              cushionColor={props.colors.cushion ?? DEFAULT_COLORS.cushion}
            />
          </Pick>
        )}
        {props.rebarLines && <Rebar lines={props.rebarLines} />}
        {props.baseCourse && (
          <Pick kind="baseCourse" {...pick}>
            <BaseLayers
              bc={props.baseCourse}
              geometry={geometry}
              y0={slabTop}
              hl={hl('baseCourse')}
              wpColor={props.colors.waterproof ?? DEFAULT_COLORS.waterproof}
              mortarColor={props.colors.mortar ?? DEFAULT_COLORS.mortar}
            />
          </Pick>
        )}
        {props.floor && (
          <Pick kind="screed" {...pick}>
            <FloorLayers
              floor={props.floor}
              y0={slabTop}
              hl={hl('screed')}
              insColor={props.colors.insulation ?? DEFAULT_COLORS.insulation}
              screedColor={props.colors.screed ?? DEFAULT_COLORS.screed}
            />
          </Pick>
        )}
        {props.pipes &&
          props.pipes.paths.map((path, i) => (
            <Rebar
              key={`pipe${i}`}
              color={PIPE_COLORS[i % PIPE_COLORS.length]}
              lines={path.flatMap((part) =>
                part.slice(1).map((b, k) => ({ a: part[k], b, y: slabTop + props.pipes!.y })),
              )}
            />
          ))}
        <group position={[0, base * MM, 0]}>
        {props.masonryLines && <Rebar lines={props.masonryLines} color="#111111" />}
        {props.columns.map((c) => (
          <Column3D
            key={`col${c.id}`}
            c={c}
            selected={props.selectedColumnId === c.id}
            onSelect={props.onSelectColumn}
            onMenu={props.onColumnMenu}
            onHover={(on) => !dragging && setHover(on ? { type: 'column', id: c.id } : null)}
            color={props.colors.columns?.[c.id] ?? DEFAULT_COLORS.column}
          />
        ))}
        {props.mauerlat && (
          <Pick kind="mauerlat" {...pick}>
            <Mauerlat3D
              m={props.mauerlat}
              hl={hl('mauerlat')}
              color={props.colors.mauerlat ?? DEFAULT_COLORS.mauerlat}
              wpColor={props.colors.waterproof ?? DEFAULT_COLORS.waterproof}
            />
          </Pick>
        )}
        <Pick kind="ring" {...pick}>
          <MonolithRings
            rings={props.rings}
            geometry={geometry}
            seeThrough={!!props.masonryLines}
            hl={hl('ring')}
            color={props.colors.ring ?? DEFAULT_COLORS.ring}
          />
        </Pick>
        <Blocks
          blocks={visible}
          seeThrough={!!props.masonryLines}
          geometry={geometry}
          selectedWallId={props.selectedWallId}
          colors={props.colors}
          showCuts={props.showCuts}
          onHover={(b) => !dragging && setHover(b ? { type: 'block', b } : null)}
          onSelectWall={props.onSelectWall}
          onWallMenu={props.onWallMenu}
        />
        {hover?.type === 'block' && geometry.get(hover.b.wallId) && (
          <Highlight b={hover.b} g={geometry.get(hover.b.wallId)!} />
        )}
        <Openings {...props} setDragging={setDragging} onHover={(o) => !dragging && setHover(o ? { type: 'opening', o } : null)} />
        </group>
        <gridHelper
          args={[Math.ceil(bounds.size + 20), Math.ceil(bounds.size + 20), ...gridColors()]}
          position={[bounds.cx, -0.001, bounds.cz]}
        />
        <OrbitControls makeDefault enableDamping dampingFactor={0.12} />
        <FitCamera bounds={bounds} token={fitToken} />
      </Canvas>

      <div className="legend">
        <label title="Красить подрезанные блоки (добор из нового блока / из обрезка)">
          <input type="checkbox" checked={props.showCuts} onChange={(e) => props.onShowCuts(e.target.checked)} />
          подрезки
        </label>
        {(Object.keys(KIND_COLORS) as PieceKind[])
          .filter((k) => props.showCuts || k === 'whole')
          .map((k) => (
            <span key={k}>
              <i style={{ background: k === 'whole' ? DEFAULT_COLORS.whole : KIND_COLORS[k] }} />
              {k === 'whole' && !props.showCuts ? 'блок' : KIND_LABELS[k]}
            </span>
          ))}
        <span>
          <i style={{ background: props.colors.uBlock ?? U_COLOR }} />
          U-блок (перемычки, армопояс)
        </span>
        {foundation && (
          <span>
            <i style={{ background: '#a3a7ad' }} />
            плита · <i style={{ background: '#d6bf8a' }} />
            подушка · сетка — уровень земли
          </span>
        )}
      </div>

      {hover?.type === 'block' && (
        <div className="hover-card">
          <strong>
            {hover.b.material === 'u' ? 'U-блок ' : ''}
            {Math.round(hover.b.length)}×{Math.round(hover.b.height)}×{hover.b.thickness} мм
          </strong>
          <span>
            Стена {hover.b.wallId} · ряд {hover.b.row + 1} · {KIND_LABELS[hover.b.kind]}
          </span>
          <span>
            От начала кладки: {Math.round(hover.b.x)} мм · блок №{hover.b.stock + 1}
          </span>
        </div>
      )}
      {hover?.type === 'object' && (
        <div className="hover-card">
          <strong>{OBJECT_LABELS[hover.kind]}</strong>
          <span>ПКМ — настройки раздела</span>
        </div>
      )}
      {hover?.type === 'column' && (
        <div className="hover-card">
          <strong>Колонна {hover.id}</strong>
          <span>Клик — выбрать · ПКМ — размеры и высота</span>
        </div>
      )}
      {hover?.type === 'opening' && hoverOpening && (
        <div className="hover-card">
          <strong>
            {openingName(hoverOpening)}: {hoverOpening.width}×{hoverOpening.height} мм
          </strong>
          <span>
            {hoverOpening.kind === 'window' ? `Низ ${hoverOpening.sill} мм от чистого пола · ` : ''}
            отступ {hoverOpening.offset} мм от начала стены
          </span>
          <span>Тяните проём или ручки на краях · ПКМ — параметры</span>
        </div>
      )}
      <div className="viewer-hint">ЛКМ — вращать · ПКМ (тянуть) — двигать · ПКМ по любому объекту — параметры · колесо — масштаб</div>
    </div>
  );
}

/** Обёртка для общего объекта: наведение — подсветка и подсказка, ПКМ — меню раздела */
function Pick({
  kind,
  onHover,
  onMenu,
  children,
}: {
  kind: Object3D;
  onHover: (k: Object3D | null) => void;
  onMenu: (k: Object3D, x: number, y: number) => void;
  children: ReactNode;
}) {
  return (
    <group
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(kind);
        document.body.style.cursor = 'context-menu';
      }}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerOut={() => {
        onHover(null);
        document.body.style.cursor = '';
      }}
      onContextMenu={(e: ThreeEvent<MouseEvent>) => {
        if (e.delta > 4) return;
        e.stopPropagation();
        e.nativeEvent.preventDefault();
        onMenu(kind, e.nativeEvent.clientX, e.nativeEvent.clientY);
      }}
    >
      {children}
    </group>
  );
}

/** Утеплитель и стяжка в комнатах (полупрозрачно, чтобы не закрывать кладку) */
function FloorLayers({
  floor,
  y0,
  hl,
  insColor,
  screedColor,
}: {
  floor: NonNullable<Props['floor']>;
  y0: number;
  hl: boolean;
  insColor: string;
  screedColor: string;
}) {
  const st = floor.seeThrough;
  const layer = (r: PlanRect, yb: number, h: number, color: string, opacity: number, key: string) =>
    h > 0 ? (
      <mesh
        key={key}
        position={[((r.x0 + r.x1) / 2) * MM, (yb + h / 2) * MM, ((r.y0 + r.y1) / 2) * MM]}
        scale={[(r.x1 - r.x0) * MM, h * MM, (r.y1 - r.y0) * MM]}
      >
        <boxGeometry args={[1, 1, 1]} />
        {/* key — three.js не подхватывает смену transparent на лету */}
        <meshStandardMaterial
          key={st ? 't' : 'o'}
          {...(hl ? HL : NO_HL)}
          color={color}
          roughness={1}
          transparent={st}
          opacity={st ? opacity : 1}
          depthWrite={!st}
        />
      </mesh>
    ) : null;
  return (
    <group>
      {floor.rects.map((r, i) => layer(r, y0, floor.insulation, insColor, 0.55, `fi${i}`))}
      {floor.rects.map((r, i) => layer(r, y0 + floor.insulation, floor.screed, screedColor, 0.8, `fs${i}`))}
    </group>
  );
}

/** Колонна в 3D: подсветка при наведении, клик — выбрать, ПКМ — меню */
function Column3D({
  c,
  selected,
  onSelect,
  onMenu,
  onHover,
  color: base,
}: {
  color: string;
  c: { id: number; rect: PlanRect; height: number };
  selected: boolean;
  onSelect: (id: number) => void;
  onMenu: (id: number, x: number, y: number) => void;
  onHover: (on: boolean) => void;
}) {
  const [hover, setHoverState] = useState(false);
  const setHover = (on: boolean) => {
    setHoverState(on);
    onHover(on);
  };
  const color = selected ? '#4f8fe8' : base;
  return (
    <mesh
      position={[((c.rect.x0 + c.rect.x1) / 2) * MM, (c.height / 2) * MM, ((c.rect.y0 + c.rect.y1) / 2) * MM]}
      scale={[(c.rect.x1 - c.rect.x0) * MM, c.height * MM, (c.rect.y1 - c.rect.y0) * MM]}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = '';
      }}
      onPointerMove={(e) => e.stopPropagation()}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        if (e.delta > 4) return;
        e.stopPropagation();
        onSelect(c.id);
      }}
      onContextMenu={(e: ThreeEvent<MouseEvent>) => {
        if (e.delta > 4) return;
        e.stopPropagation();
        e.nativeEvent.preventDefault();
        onMenu(c.id, e.nativeEvent.clientX, e.nativeEvent.clientY);
      }}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={color} roughness={0.9} {...(hover && !selected ? HL : NO_HL)} />
      <Edges color={selected ? '#2f6fd1' : '#5d6166'} />
    </mesh>
  );
}

/** Мауэрлат: брус или пакет досок (каждый слой — отдельным брусом с рёбрами) */
function Mauerlat3D({
  m,
  hl,
  color,
  wpColor,
}: {
  m: NonNullable<Props['mauerlat']>;
  hl: boolean;
  color: string;
  wpColor: string;
}) {
  let y = m.y + m.wp;
  const layers = m.layers.map((h) => {
    const y0 = y;
    y += h;
    return { y0, h };
  });
  /** Прямоугольник и ручные отрезки (в виде повёрнутых брусков) одной высоты */
  const piece = (key: string, y0: number, h: number, grow: number, mat: ReactNode, edges?: string) => [
    ...m.rects.map((r, i) => (
      <mesh
        key={`${key}r${i}`}
        position={[((r.x0 + r.x1) / 2) * MM, (y0 + h / 2) * MM, ((r.y0 + r.y1) / 2) * MM]}
        scale={[(r.x1 - r.x0 + 2 * grow) * MM, h * MM, (r.y1 - r.y0 + 2 * grow) * MM]}
      >
        <boxGeometry args={[1, 1, 1]} />
        {mat}
        {edges && <Edges color={edges} />}
      </mesh>
    )),
    ...m.segs.map((g, i) => {
      const len = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
      // продлеваем на полширины — чтобы отрезок заходил в периметр/на колонну целиком
      return (
        <mesh
          key={`${key}s${i}`}
          position={[((g.a.x + g.b.x) / 2) * MM, (y0 + h / 2) * MM, ((g.a.y + g.b.y) / 2) * MM]}
          rotation={[0, -Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x), 0]}
          scale={[(len + m.width + 2 * grow) * MM, h * MM, (m.width + 2 * grow) * MM]}
        >
          <boxGeometry args={[1, 1, 1]} />
          {mat}
          {edges && <Edges color={edges} />}
        </mesh>
      );
    }),
  ];
  const wood = <meshStandardMaterial color={color} roughness={0.85} {...(hl ? HL : NO_HL)} />;
  return (
    <group>
      {m.wp > 0 &&
        piece('wp', m.y, m.wp, m.wpMargin, <meshStandardMaterial color={wpColor} roughness={1} {...(hl ? HL : NO_HL)} />)}
      {layers.flatMap(({ y0, h }, li) => piece(`l${li}`, y0, h - 1, 0, wood, '#8a6a3c'))}
    </group>
  );
}

function BaseLayers({
  bc,
  geometry,
  y0,
  hl,
  wpColor,
  mortarColor,
}: {
  bc: BaseCourseResult;
  geometry: Map<number, WallGeometry>;
  y0: number;
  hl: boolean;
  wpColor: string;
  mortarColor: string;
}) {
  const mortarH = bc.height - bc.waterproofHeight;
  const box = (wallId: number, x0: number, x1: number, yb: number, yt: number, extra: number, key: string, color: string) => {
    const g = geometry.get(wallId);
    if (!g || yt - yb <= 0) return null;
    const p = wallPoint(g, (x0 + x1) / 2, (yb + yt) / 2);
    return (
      <mesh
        key={key}
        position={[p.x, p.y, p.z]}
        rotation={[0, wallRotY(g), 0]}
        scale={[(x1 - x0 + 2 * extra) * MM, (yt - yb) * MM, (g.thickness + 2 * extra) * MM]}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={color} roughness={1} {...(hl ? HL : NO_HL)} />
      </mesh>
    );
  };
  return (
    <group>
      {bc.waterproofSegments.map((sg, i) =>
        box(sg.wallId, sg.x0, sg.x1, y0, y0 + bc.waterproofHeight, bc.margin, `wp${i}`, wpColor),
      )}
      {bc.mortarSegments.map((sg, i) =>
        box(sg.wallId, sg.x0, sg.x1, y0 + bc.waterproofHeight, y0 + bc.waterproofHeight + mortarH, 0, `m${i}`, mortarColor),
      )}
    </group>
  );
}

function MonolithRings({
  rings,
  geometry,
  seeThrough,
  hl,
  color,
}: {
  rings: RingResult[];
  geometry: Map<number, WallGeometry>;
  seeThrough: boolean;
  hl: boolean;
  color: string;
}) {
  return (
    <group>
      {rings
        .filter((r) => r.kind === 'monolith')
        .map((r) => {
          const g = geometry.get(r.wallId);
          if (!g) return null;
          const p = wallPoint(g, (r.rect.x0 + r.rect.x1) / 2, (r.rect.y0 + r.rect.y1) / 2);
          return (
            <mesh
              key={r.wallId}
              position={[p.x, p.y, p.z]}
              rotation={[0, wallRotY(g), 0]}
              scale={[(r.rect.x1 - r.rect.x0) * MM, (r.rect.y1 - r.rect.y0) * MM, g.thickness * MM]}
            >
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial
                key={seeThrough ? 'see-through' : 'solid'}
                {...(hl ? HL : NO_HL)}
                color={color}
                roughness={0.95}
                transparent={seeThrough}
                opacity={seeThrough ? 0.3 : 1}
                depthWrite={!seeThrough}
              />
            </mesh>
          );
        })}
    </group>
  );
}

function Rebar({ lines, color = '#c0462b' }: { lines: RebarLine[]; color?: string }) {
  const geom = useMemo(() => {
    const pos = new Float32Array(lines.length * 6);
    lines.forEach((l, i) => {
      pos.set([l.a.x * MM, l.y * MM, l.a.y * MM, l.b.x * MM, l.y * MM, l.b.y * MM], i * 6);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, [lines]);
  useEffect(() => () => geom.dispose(), [geom]);
  return (
    <lineSegments geometry={geom} raycast={() => null}>
      <lineBasicMaterial color={color} />
    </lineSegments>
  );
}

function Slab({
  f,
  seeThrough,
  hl,
  color,
  cushionColor,
}: {
  f: FoundationResult;
  seeThrough: boolean;
  hl: boolean;
  color: string;
  cushionColor: string;
}) {
  const box = (r: PlanRect, y0: number, y1: number) => ({
    position: [((r.x0 + r.x1) / 2) * MM, ((y0 + y1) / 2) * MM, ((r.y0 + r.y1) / 2) * MM] as [number, number, number],
    scale: [(r.x1 - r.x0) * MM, (y1 - y0) * MM, (r.y1 - r.y0) * MM] as [number, number, number],
  });
  return (
    <group>
      {f.slab.map((r, i) => (
        <mesh key={`s${i}`} {...box(r, f.bottom, f.top)}>
          <boxGeometry args={[1, 1, 1]} />
          {/* key: смена прозрачности требует нового материала, иначе three.js её не применяет */}
          <meshStandardMaterial
            key={seeThrough ? 'see-through' : 'solid'}
            {...(hl ? HL : NO_HL)}
            color={color}
            roughness={0.95}
            transparent={seeThrough}
            opacity={seeThrough ? 0.25 : 1}
            depthWrite={!seeThrough}
          />
        </mesh>
      ))}
      {f.cushion.map((r, i) => (
        <mesh key={`c${i}`} {...box(r, f.cushionBottom, f.bottom)}>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial {...(hl ? HL : NO_HL)} color={cushionColor} roughness={1} transparent opacity={0.55} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function Openings(
  props: Props & { setDragging: (v: boolean) => void; onHover: (o: OpeningResult | null) => void },
) {
  const { openings, geometry, openingData, selectedOpeningId } = props;
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;

  function startDrag(e: ThreeEvent<PointerEvent>, id: number, mode: DragMode) {
    if (e.button !== 0) return;
    const op = openingData.get(id);
    const g = op && geometry.get(op.wallId);
    if (!op || !g) return;
    e.stopPropagation();
    props.onSelectOpening(id);

    const dirW = new THREE.Vector3(g.dir.x, 0, g.dir.y);
    const normal = new THREE.Vector3(-g.dir.y, 0, g.dir.x);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      normal,
      new THREE.Vector3(g.origin.x * MM, 0, g.origin.y * MM),
    );
    const start = e.ray.intersectPlane(plane, new THREE.Vector3());
    if (!start) return;

    const lim = props.limitsFor(op);
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let last: Opening | null = null;
    if (controls) controls.enabled = false;
    props.setDragging(true);

    const move = (ev: PointerEvent) => {
      const r = gl.domElement.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
      if (!hit) return;
      const d = hit.sub(start);
      last = applyDrag(op, mode, d.dot(dirW) / MM, d.y / MM, lim);
      props.onOpeningDrag(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (controls) controls.enabled = true;
      props.setDragging(false);
      document.body.style.cursor = '';
      props.onOpeningDragEnd(last);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  const setCursor = (c: string) => () => {
    document.body.style.cursor = c;
  };

  return (
    <group>
      {openings.map((o) => {
        const g = geometry.get(o.wallId);
        if (!g) return null;
        const { rect } = o;
        const w = rect.x1 - rect.x0;
        const h = rect.y1 - rect.y0;
        const c = wallPoint(g, (rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2);
        const rotY = wallRotY(g);
        const sel = o.id === selectedOpeningId;
        const color = props.colors.openings?.[o.id] ?? (o.kind === 'window' ? DEFAULT_COLORS.window : DEFAULT_COLORS.door);
        return (
          <group key={o.id}>
            <mesh
              position={[c.x, c.y, c.z]}
              rotation={[0, rotY, 0]}
              scale={[w * MM, h * MM, (g.thickness + 6) * MM]}
              onPointerDown={(e) => startDrag(e, o.id, 'move')}
              onPointerOver={(e) => {
                e.stopPropagation();
                props.onHover(o);
                document.body.style.cursor = 'move';
              }}
              onPointerOut={() => {
                props.onHover(null);
                document.body.style.cursor = '';
              }}
              onContextMenu={(e) => {
                if (e.delta > 4) return;
                e.stopPropagation();
                e.nativeEvent.preventDefault();
                props.onOpeningMenu(o.id, e.nativeEvent.clientX, e.nativeEvent.clientY);
              }}
            >
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial
                color={color}
                transparent
                opacity={sel ? 0.55 : o.kind === 'window' ? 0.3 : 0.45}
                depthWrite={false}
                emissive={sel ? ACCENT : '#000000'}
                emissiveIntensity={sel ? 0.35 : 0}
              />
              <Edges color={sel ? ACCENT : o.kind === 'window' ? '#3d7fb8' : '#6b4527'} />
            </mesh>
            {sel && (
              <Handles
                o={o}
                g={g}
                onStart={(e, mode) => startDrag(e, o.id, mode)}
                onCursor={setCursor}
              />
            )}
          </group>
        );
      })}
    </group>
  );
}

function Handles({
  o,
  g,
  onStart,
  onCursor,
}: {
  o: OpeningResult;
  g: WallGeometry;
  onStart: (e: ThreeEvent<PointerEvent>, mode: DragMode) => void;
  onCursor: (c: string) => () => void;
}) {
  const { rect } = o;
  const xm = (rect.x0 + rect.x1) / 2;
  const ym = (rect.y0 + rect.y1) / 2;
  const items: { mode: DragMode; along: number; y: number; cursor: string }[] = [
    { mode: 'left', along: rect.x0, y: ym, cursor: 'ew-resize' },
    { mode: 'right', along: rect.x1, y: ym, cursor: 'ew-resize' },
    { mode: 'top', along: xm, y: rect.y1, cursor: 'ns-resize' },
  ];
  if (o.kind === 'window') items.push({ mode: 'bottom', along: xm, y: rect.y0, cursor: 'ns-resize' });
  const rotY = wallRotY(g);
  const s = 130 * MM;

  return (
    <>
      {items.map((it) => {
        const p = wallPoint(g, it.along, it.y);
        return (
          <mesh
            key={it.mode}
            position={[p.x, p.y, p.z]}
            rotation={[0, rotY, 0]}
            scale={[s, s, (g.thickness + 120) * MM]}
            onPointerDown={(e) => onStart(e, it.mode)}
            onPointerOver={(e) => {
              e.stopPropagation();
              onCursor(it.cursor)();
            }}
            onPointerOut={onCursor('')}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={ACCENT} emissive={ACCENT} emissiveIntensity={0.4} />
          </mesh>
        );
      })}
    </>
  );
}

function Blocks({
  blocks,
  seeThrough,
  geometry,
  selectedWallId,
  colors,
  showCuts,
  onHover,
  onSelectWall,
  onWallMenu,
}: {
  blocks: PlacedBlock[];
  seeThrough: boolean;
  geometry: Map<number, WallGeometry>;
  selectedWallId: number | null;
  colors: SceneColors;
  showCuts: boolean;
  onHover: (b: PlacedBlock | null) => void;
  onSelectWall: (id: number) => void;
  onWallMenu: (id: number, clientX: number, clientY: number) => void;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  /** «Клей» в швах: подложка за каждым блоком на всю длину/высоту с шагом, чуть тоньше стены — без просветов */
  const jointRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const jm = jointRef.current;
    if (!jm) return;
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const scale = new THREE.Vector3();
    // соседи по ряду и ряд ниже — шов закрываем, только если с той стороны есть блок
    const rows = new Map<string, PlacedBlock[]>();
    for (const b of blocks) {
      const k = `${b.wallId}:${b.row}`;
      const list = rows.get(k);
      if (list) list.push(b);
      else rows.set(k, [b]);
    }
    blocks.forEach((b, i) => {
      const g = geometry.get(b.wallId)!;
      const same = rows.get(`${b.wallId}:${b.row}`) ?? [];
      const below = rows.get(`${b.wallId}:${b.row - 1}`) ?? [];
      const hasLeft = same.some((o) => o !== b && Math.abs(o.x + o.length - b.x) < 10);
      const hasBelow = below.some((o) => o.x < b.x + b.length && o.x + o.length > b.x);
      // закрываем шов слева и снизу; сверху и справа — на 1 мм внутри видимого блока (без мерцания граней)
      const x0 = hasLeft ? b.x - GAP / 2 - JOINT_FILL : b.x + GAP / 2 + 1;
      const x1 = b.x + b.length - GAP / 2 - 1;
      const y0 = hasBelow ? b.y - GAP / 2 - JOINT_FILL : b.y + GAP / 2 + 1;
      const y1 = b.y + b.height - GAP / 2 - 1;
      const p = wallPoint(g, (x0 + x1) / 2, (y0 + y1) / 2);
      pos.set(p.x, p.y, p.z);
      q.setFromAxisAngle(yAxis, wallRotY(g));
      scale.set((x1 - x0) * MM, (y1 - y0) * MM, Math.max(b.thickness - 8, 1) * MM);
      m.compose(pos, q, scale);
      jm.setMatrixAt(i, m);
    });
    jm.count = blocks.length;
    jm.instanceMatrix.needsUpdate = true;
    jm.computeBoundingSphere();
  }, [blocks, geometry, seeThrough]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    blocks.forEach((b, i) => {
      const g = geometry.get(b.wallId)!;
      const p = wallPoint(g, b.x + b.length / 2, b.y + b.height / 2);
      pos.set(p.x, p.y, p.z);
      q.setFromAxisAngle(yAxis, wallRotY(g));
      scale.set(Math.max(b.length - GAP, 1) * MM, Math.max(b.height - GAP, 1) * MM, b.thickness * MM);
      m.compose(pos, q, scale);
      mesh.setMatrixAt(i, m);
      const wallColor = colors.walls?.[b.wallId] ?? DEFAULT_COLORS.whole;
      const uColor = colors.uBlock ?? DEFAULT_COLORS.uBlock;
      color.set(b.material === 'u' ? uColor : showCuts && b.kind !== 'whole' ? KIND_COLORS[b.kind] : wallColor);
      if (b.material === 'u' && b.kind !== 'whole' && showCuts) color.multiplyScalar(0.85);
      if (b.wallId === selectedWallId) color.lerp(SELECT_TINT, 0.4);
      mesh.setColorAt(i, color);
    });
    mesh.count = blocks.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [blocks, geometry, selectedWallId, colors, showCuts]);

  if (!blocks.length) return null;

  return (
    <>
    {!seeThrough && (
      <instancedMesh key={`j${blocks.length}`} ref={jointRef} args={[undefined, undefined, blocks.length]} raycast={() => null}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#a8a498" roughness={1} />
      </instancedMesh>
    )}
    <instancedMesh
      key={blocks.length}
      ref={ref}
      args={[undefined, undefined, blocks.length]}
      onPointerMove={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        if (e.instanceId != null) onHover(blocks[e.instanceId] ?? null);
      }}
      onPointerOut={() => onHover(null)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        if (e.delta > 4 || e.instanceId == null) return;
        e.stopPropagation();
        const b = blocks[e.instanceId];
        if (b) onSelectWall(b.wallId);
      }}
      onContextMenu={(e: ThreeEvent<MouseEvent>) => {
        // ПКМ с перетаскиванием — это сдвиг камеры, меню не открываем
        if (e.delta > 4 || e.instanceId == null) return;
        e.stopPropagation();
        e.nativeEvent.preventDefault();
        const b = blocks[e.instanceId];
        if (b) onWallMenu(b.wallId, e.nativeEvent.clientX, e.nativeEvent.clientY);
      }}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial
        key={seeThrough ? 'see-through' : 'solid'}
        roughness={0.9}
        metalness={0}
        transparent={seeThrough}
        opacity={seeThrough ? 0.3 : 1}
        depthWrite={!seeThrough}
      />
    </instancedMesh>
    </>
  );
}

function Highlight({ b, g }: { b: PlacedBlock; g: WallGeometry }) {
  const p = wallPoint(g, b.x + b.length / 2, b.y + b.height / 2);
  return (
    <mesh
      position={[p.x, p.y, p.z]}
      rotation={[0, wallRotY(g), 0]}
      scale={[(b.length + 4) * MM, (b.height + 4) * MM, (b.thickness + 4) * MM]}
      raycast={() => null}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color={ACCENT} transparent opacity={0.25} depthWrite={false} />
      <Edges color={ACCENT} />
    </mesh>
  );
}

/** Сетка земли — чуть темнее фона, чтобы была видна, но не мешала */
function gridColors(): [string, string] {
  const dark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return dark ? ['#3b414b', '#31363e'] : ['#c3c9cf', '#d5dadf'];
}

function FitCamera({ bounds, token }: { bounds: Bounds; token: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update(): void } | null;
  const latest = useRef(bounds);
  latest.current = bounds;

  useEffect(() => {
    const { cx, cz, size, h } = latest.current;
    const dist = Math.max(size, h * 1.6, 3) * 1.3;
    camera.position.set(cx - dist * 0.45, h / 2 + dist * 0.65, cz + dist * 0.85);
    if (controls) {
      controls.target.set(cx, h / 2, cz);
      controls.update();
    } else {
      camera.lookAt(cx, h / 2, cz);
    }
  }, [token, controls, camera]);

  return null;
}
