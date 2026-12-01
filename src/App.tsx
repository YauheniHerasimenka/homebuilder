import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { cfgKey, readProject, writeProject } from './storage/projects';
import { DEFAULT_SETTINGS } from './core/catalog';
import { estimateProject } from './core/estimate';
import { computeFoundation, DEFAULT_FOUNDATION, type FoundationSettings } from './core/foundation';
import { computeRebar, DEFAULT_REBAR, type RebarSettings } from './core/rebar';
import { computeRing, DEFAULT_RING, type RingSettings } from './core/ring';
import { computeBaseCourse, DEFAULT_BASE_COURSE, type BaseCourseSettings } from './core/baseCourse';
import {
  computeFormwork,
  computeRingFormwork,
  DEFAULT_FORMWORK,
  DEFAULT_RING_FORMWORK,
  type FormworkSettings,
  type RingFormworkSettings,
} from './core/formwork';
import { computeMasonryRebar, DEFAULT_MASONRY_REBAR, type MasonryRebarSettings } from './core/masonryRebar';
import { axisLength } from './core/geometry';
import { findRooms } from './core/rooms';
import { outsideSides } from './core/wallRoles';
import { keepOpenings } from './core/edit';
import { alignToRows, clampOpening, type OpeningLimits } from './core/openings';
import { STANDARD_PRESETS } from './core/presets';
import type {
  BlockSize,
  LayoutSettings,
  Opening,
  OpeningKind,
  OpeningPreset,
  Point,
  Project,
  SlabArea,
  Wall,
  WallRole,
} from './core/types';
import { BlockSelect } from './ui/BlockSelect';
import { ContextMenu } from './ui/ContextMenu';
import { FoundationPanel } from './ui/FoundationPanel';
import { RebarPanel } from './ui/RebarPanel';
import { MasonryRebarPanel } from './ui/MasonryRebarPanel';
import { RingPanel } from './ui/RingPanel';
import { BaseCoursePanel } from './ui/BaseCoursePanel';
import { FormworkPanel } from './ui/FormworkPanel';
import { RingFormworkPanel } from './ui/RingFormworkPanel';
import { NumberField } from './ui/NumberField';
import { OpeningPanel } from './ui/OpeningPanel';
import { SlabPanel } from './ui/SlabPanel';
import { Panel } from './ui/Panel';
import { PlanEditor, type Selection, type Tool } from './ui/PlanEditor';
import { downloadEstimatePdf } from './export/estimatePdf';
import { Results } from './ui/Results';
import { useHistory } from './ui/useHistory';
import { usePersistentState } from './ui/usePersistentState';
import { Viewer3D } from './ui/Viewer3D';
import { WallPanel } from './ui/WallPanel';

interface Config {
  height: number;
  /** Чистый пол выше низа кладки на, мм */
  floorOffset: number;
  defaultBlock: BlockSize;
  /** Блок для перегородок — ставится сам, когда стене выбирают тип «Перегородка» */
  partitionBlock: BlockSize;
  joint: number;
  bondOffset: number;
  minPiece: number;
  reservePct: number;
  lintelBearing: number;
  uBlockLength: number;
  foundation: FoundationSettings;
  rebar: RebarSettings;
  masonryRebar: MasonryRebarSettings;
  ring: RingSettings;
  baseCourse: BaseCourseSettings;
  formwork: FormworkSettings;
  ringFormwork: RingFormworkSettings;
}

const DEFAULT_CONFIG: Config = {
  height: 3000,
  floorOffset: 0,
  defaultBlock: { length: 625, height: 250, thickness: 300 },
  partitionBlock: { length: 625, height: 250, thickness: 100 },
  joint: DEFAULT_SETTINGS.joint,
  bondOffset: DEFAULT_SETTINGS.bondOffset,
  minPiece: DEFAULT_SETTINGS.minPiece,
  reservePct: DEFAULT_SETTINGS.reservePct,
  lintelBearing: DEFAULT_SETTINGS.lintelBearing,
  uBlockLength: DEFAULT_SETTINGS.uBlockLength,
  foundation: DEFAULT_FOUNDATION,
  rebar: DEFAULT_REBAR,
  masonryRebar: DEFAULT_MASONRY_REBAR,
  ring: DEFAULT_RING,
  baseCourse: DEFAULT_BASE_COURSE,
  formwork: DEFAULT_FORMWORK,
  ringFormwork: DEFAULT_RING_FORMWORK,
};

function sampleProject(block: BlockSize): Project {
  const pts: [number, number, number, number][] = [
    [0, 0, 9000, 0],
    [9000, 0, 9000, 8000],
    [9000, 8000, 0, 8000],
    [0, 8000, 0, 0],
    [4500, 0, 4500, 8000],
  ];
  const walls = pts.map(([ax, ay, bx, by], i) => ({ id: i + 1, a: { x: ax, y: ay }, b: { x: bx, y: by }, block }));
  const openings: Opening[] = [
    { id: 1, wallId: 1, kind: 'window', offset: 1400, width: 1500, height: 1500, sill: 800 },
    { id: 2, wallId: 1, kind: 'window', offset: 6100, width: 1500, height: 1500, sill: 800 },
    { id: 3, wallId: 3, kind: 'door', offset: 2000, width: 1000, height: 2100, sill: 0 },
    { id: 4, wallId: 5, kind: 'door', offset: 3500, width: 900, height: 2070, sill: 0 },
  ];
  return { walls, openings };
}

interface AppProps {
  projectId: string;
  projectName: string;
  /** Меню проектов (вверху левой колонки) */
  projectMenu: ReactNode;
  /** Вызывается после автосохранения */
  onSaved: () => void;
}

type ViewMode = 'split' | 'plan' | '3d';
const nextId = (items: { id: number }[]) => Math.max(0, ...items.map((i) => i.id)) + 1;

export default function App({ projectId, projectName, projectMenu, onSaved }: AppProps) {
  const [cfg, setCfg] = usePersistentState<Config>(cfgKey(projectId), DEFAULT_CONFIG);
  const [customPresets, setCustomPresets] = usePersistentState<{ list: OpeningPreset[] }>('homebuilder.presets', { list: [] });
  const [activePreset, setActivePreset] = usePersistentState<Record<OpeningKind, string>>('homebuilder.activePreset', {
    window: 'w-1200x1500',
    door: 'd-900',
  });
  // нет данных — самый первый запуск: показываем пример
  const history = useHistory<Project>(() => readProject(projectId) ?? sampleProject(DEFAULT_CONFIG.defaultBlock));
  const project = history.value;
  /** Стены во время перетаскивания на плане (в историю — по отпусканию) */
  const [wallsDraft, setWallsDraft] = useState<Wall[] | null>(null);
  const walls = wallsDraft ?? project.walls;

  const [magnet, setMagnet] = usePersistentState<{ on: boolean }>('homebuilder.magnet', { on: false });
  const [selection, setSelection] = useState<Selection>(null);
  const [tool, setTool] = useState<Tool>('wall');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [fitToken, setFitToken] = useState(0);
  const [maxRow, setMaxRow] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ sel: NonNullable<Selection>; x: number; y: number } | null>(null);
  /** Проём, который сейчас тянут в 3D (в историю попадает только по отпусканию) */
  const [draft, setDraft] = useState<Opening | null>(null);

  // Старые настройки плиты (до галочки подушки): переводим на новые умолчания — плита по кладке, без подушки.
  useEffect(() => {
    if (cfg.foundation.cushionEnabled === undefined) {
      setCfg((c) => ({ ...c, foundation: { ...DEFAULT_FOUNDATION, ...c.foundation, overhang: 0, cushionEnabled: false } }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Автосохранение проекта (настройки сохраняет usePersistentState)
  const [loaded] = useState(project);
  useEffect(() => {
    writeProject(projectId, project);
    if (project !== loaded) onSaved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, projectId]);
  const [loadedCfg] = useState(cfg);
  useEffect(() => {
    if (cfg !== loadedCfg) onSaved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg]);

  const openings = useMemo(
    () => {
      const base = wallsDraft ? keepOpenings(project.walls, wallsDraft, project.openings) : project.openings;
      return draft ? base.map((o) => (o.id === draft.id ? draft : o)) : base;
    },
    [project.walls, project.openings, wallsDraft, draft],
  );

  const settings: LayoutSettings = {
    ...DEFAULT_SETTINGS,
    joint: cfg.joint,
    bondOffset: cfg.bondOffset,
    minPiece: cfg.minPiece,
    reservePct: cfg.reservePct,
    lintelBearing: cfg.lintelBearing,
    uBlockLength: cfg.uBlockLength,
  };

  const estimate = useMemo(
    () =>
      estimateProject(
        {
          walls,
          openings,
          height: cfg.height,
          floorOffset: cfg.floorOffset,
          ring: { enabled: cfg.ring.enabled, kind: cfg.ring.kind, height: cfg.ring.height },
        },
        settings,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [walls, openings, cfg],
  );

  const roles = useMemo(() => new Map(estimate.walls.map((w) => [w.wallId, w.role])), [estimate.walls]);
  const rooms = useMemo(() => findRooms(walls, estimate.geometry), [walls, estimate.geometry]);
  const outerSide = useMemo(() => outsideSides(walls, estimate.geometry), [walls, estimate.geometry]);
  const roomsArea = rooms.reduce((a, r) => a + r.areaM2, 0);
  const autoRoleOf = (id: number) => estimate.walls.find((w) => w.wallId === id)?.autoRole ?? 'exterior';
  const sameBlock = (a: BlockSize, b: BlockSize) =>
    a.length === b.length && a.height === b.height && a.thickness === b.thickness;

  /** Смена типа стены: перегородке — блок перегородки, несущей — основной блок (если стоял блок перегородки). */
  function setWallRole(id: number, role: WallRole | undefined) {
    const resolved = role ?? autoRoleOf(id);
    updateWall(id, (w) => {
      let block = w.block;
      if (resolved === 'partition') block = cfg.partitionBlock;
      else if (sameBlock(w.block, cfg.partitionBlock)) block = cfg.defaultBlock;
      return { ...w, role, block };
    });
  }

  function applyPartitionBlock() {
    history.set((p) => ({
      ...p,
      walls: p.walls.map((w) => (roles.get(w.id) === 'partition' ? { ...w, block: cfg.partitionBlock } : w)),
    }));
  }
  const partitionsToUpdate = walls.filter(
    (w) => roles.get(w.id) === 'partition' && !sameBlock(w.block, cfg.partitionBlock),
  ).length;

  const slabs = useMemo(() => project.slabs ?? [], [project.slabs]);
  const foundation = useMemo(
    () => computeFoundation(walls, estimate.geometry, cfg.foundation, slabs),
    [walls, estimate.geometry, cfg.foundation, slabs],
  );

  const rebar = useMemo(
    () =>
      foundation
        ? computeRebar(foundation.slab, foundation.perimeterM, cfg.foundation.thickness, foundation.bottom, cfg.rebar)
        : null,
    [foundation, cfg.foundation.thickness, cfg.rebar],
  );
  const [showRebar, setShowRebar] = useState(false);
  const formwork = useMemo(
    () => (foundation ? computeFormwork(foundation, cfg.foundation.thickness, cfg.formwork) : null),
    [foundation, cfg.foundation.thickness, cfg.formwork],
  );
  const masonryRebar = useMemo(
    () => computeMasonryRebar(estimate, walls, cfg.joint, cfg.masonryRebar),
    [estimate, walls, cfg.joint, cfg.masonryRebar],
  );
  const [showMasonryRebar, setShowMasonryRebar] = useState(false);
  const ring = useMemo(() => computeRing(estimate, walls, cfg.ring), [estimate, walls, cfg.ring]);
  const [showRing, setShowRing] = useState(false);
  const ringFormwork = useMemo(() => {
    const spans = estimate.rings
      .filter((r) => r.kind === 'monolith')
      .map((r) => ({
        length: r.rect.x1 - r.rect.x0,
        height: r.rect.y1 - r.rect.y0,
        thickness: walls.find((w) => w.id === r.wallId)?.block.thickness ?? 300,
      }));
    return computeRingFormwork(spans, cfg.ringFormwork);
  }, [estimate.rings, walls, cfg.ringFormwork]);
  const baseCourse = useMemo(
    () => computeBaseCourse(estimate, walls, cfg.baseCourse),
    [estimate, walls, cfg.baseCourse],
  );
  const wallRebarLines = useMemo(() => {
    const l = [...(showMasonryRebar && masonryRebar ? masonryRebar.lines : []), ...(showRing && ring ? ring.lines : [])];
    return l.length ? l : null;
  }, [showMasonryRebar, masonryRebar, showRing, ring]);
  const [slabSeeThrough, setSlabSeeThrough] = useState(false);

  const allPresets = useMemo(() => [...STANDARD_PRESETS, ...customPresets.list], [customPresets]);
  const placeKind: OpeningKind = tool === 'door' ? 'door' : 'window';
  const placePreset =
    allPresets.find((p) => p.id === activePreset[placeKind] && p.kind === placeKind) ??
    allPresets.find((p) => p.kind === placeKind)!;

  const rows = estimate.totals.maxRows;
  const shownRows = maxRow == null ? rows : Math.min(maxRow, rows);
  const setC = <K extends keyof Config>(k: K) => (v: Config[K]) => setCfg((c) => ({ ...c, [k]: v }));

  const limitsFor = useCallback(
    (op: Opening): OpeningLimits => {
      const w = walls.find((x) => x.id === op.wallId);
      return {
        axisLength: w ? axisLength(w) : op.width,
        wallHeight: cfg.height,
        floorOffset: cfg.floorOffset,
        rowPitch: (w?.block.height ?? 250) + cfg.joint,
        joint: cfg.joint,
      };
    },
    [walls, cfg.height, cfg.floorOffset, cfg.joint],
  );

  // ---- стены
  function addWall(a: Point, b: Point) {
    history.set((p) => ({ ...p, walls: [...p.walls, { id: nextId(p.walls), a, b, block: cfg.defaultBlock }] }));
  }
  function deleteWall(id: number) {
    history.set((p) => ({ walls: p.walls.filter((w) => w.id !== id), openings: p.openings.filter((o) => o.wallId !== id) }));
    setSelection(null);
    setMenu(null);
  }
  function updateWall(id: number, patch: (w: Wall) => Wall) {
    history.set((p) => ({ ...p, walls: p.walls.map((w) => (w.id === id ? patch(w) : w)) }));
  }
  function setWallLength(id: number, len: number) {
    updateWall(id, (w) => {
      const cur = axisLength(w);
      if (cur < 1) return w;
      const k = len / cur;
      return { ...w, b: { x: w.a.x + (w.b.x - w.a.x) * k, y: w.a.y + (w.b.y - w.a.y) * k } };
    });
  }

  // ---- дополнительные участки плиты
  function addSlab(r: Omit<SlabArea, 'id'>) {
    const rect = {
      x0: Math.min(r.x0, r.x1),
      y0: Math.min(r.y0, r.y1),
      x1: Math.max(r.x0, r.x1),
      y1: Math.max(r.y0, r.y1),
    };
    const id = nextId(project.slabs ?? []);
    history.set((p) => ({ ...p, slabs: [...(p.slabs ?? []), { id, ...rect }] }));
    setSelection({ kind: 'slab', id });
  }
  function updateSlab(sl: SlabArea) {
    history.set((p) => ({ ...p, slabs: (p.slabs ?? []).map((x) => (x.id === sl.id ? sl : x)) }));
  }
  function deleteSlab(id: number) {
    history.set((p) => ({ ...p, slabs: (p.slabs ?? []).filter((x) => x.id !== id) }));
    setSelection(null);
    setMenu(null);
  }

  // ---- проёмы
  function addOpening(wallId: number, offset: number) {
    const id = nextId(project.openings);
    const op = clampOpening(
      {
        id,
        wallId,
        kind: placePreset.kind,
        offset,
        width: placePreset.width,
        height: placePreset.height,
        sill: placePreset.sill,
      },
      limitsFor({ wallId } as Opening),
    );
    history.set((p) => ({ ...p, openings: [...p.openings, op] }));
    setSelection({ kind: 'opening', id });
  }
  function updateOpening(op: Opening) {
    const clamped = clampOpening(op, limitsFor(op));
    history.set((p) => ({ ...p, openings: p.openings.map((o) => (o.id === op.id ? clamped : o)) }));
  }
  function deleteOpening(id: number) {
    history.set((p) => ({ ...p, openings: p.openings.filter((o) => o.id !== id) }));
    setSelection(null);
    setMenu(null);
  }
  function savePreset(op: Opening) {
    const def = `${op.kind === 'window' ? 'Окно' : 'Дверь'} ${op.width}×${op.height}`;
    const name = prompt('Название шаблона', def);
    if (!name) return;
    const preset: OpeningPreset = {
      id: `c-${Date.now()}`,
      kind: op.kind,
      name: name.trim() || def,
      width: op.width,
      height: op.height,
      sill: op.sill,
      custom: true,
    };
    setCustomPresets((c) => ({ list: [...c.list, preset] }));
  }

  // ---- смета в PDF
  const [pdfBusy, setPdfBusy] = useState(false);
  async function downloadPdf() {
    setPdfBusy(true);
    try {
      await downloadEstimatePdf({
        projectName,
        height: cfg.height,
        floorOffset: cfg.floorOffset,
        reservePct: cfg.reservePct,
        glueBagKg: settings.glueBagKg,
        estimate,
        rooms,
        foundation: { settings: cfg.foundation, result: foundation },
        formwork: { settings: cfg.formwork, result: formwork },
        slabRebar: { settings: cfg.rebar, result: rebar },
        baseCourse: { settings: cfg.baseCourse, result: baseCourse },
        masonryRebar: { settings: cfg.masonryRebar, result: masonryRebar },
        ring: { settings: cfg.ring, result: ring },
        ringFormwork: { settings: cfg.ringFormwork, result: ringFormwork },
      });
    } catch (err) {
      console.error(err);
      alert('Не удалось сформировать PDF: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setPdfBusy(false);
    }
  }

  // ---- выбор и меню
  const select = useCallback((sel: Selection) => {
    setSelection(sel);
  }, []);
  const openMenu = useCallback((sel: NonNullable<Selection>, x: number, y: number) => {
    setSelection(sel);
    setMenu({ sel, x, y });
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);

  function deleteSelection() {
    if (!selection) return;
    if (selection.kind === 'wall') deleteWall(selection.id);
    else if (selection.kind === 'slab') deleteSlab(selection.id);
    else deleteOpening(selection.id);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyZ' && !e.shiftKey) {
          history.undo();
          e.preventDefault();
        } else if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) {
          history.redo();
          e.preventDefault();
        }
        return;
      }
      if (e.key === 'Escape') {
        setSelection(null);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelection();
        e.preventDefault();
        return;
      }
      const tools: Record<string, Tool> = { KeyV: 'select', KeyW: 'wall', KeyO: 'window', KeyD: 'door', KeyP: 'slab' };
      if (tools[e.code]) setTool(tools[e.code]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const menuWall = menu?.sel.kind === 'wall' ? walls.find((w) => w.id === menu.sel.id) : undefined;
  const menuSlab = menu?.sel.kind === 'slab' ? slabs.find((x) => x.id === menu.sel.id) : undefined;
  const menuOpening = menu?.sel.kind === 'opening' ? project.openings.find((o) => o.id === menu.sel.id) : undefined;
  const openingData = useMemo(() => new Map(openings.map((o) => [o.id, o])), [openings]);

  return (
    <div className="app">
      <aside className="sidebar">
        <header>
          <h1>HomeBuilder</h1>
          {projectMenu}
        </header>

        <Results estimate={estimate} reservePct={cfg.reservePct} roomsArea={roomsArea} roomsCount={rooms.length} />
        <MasonryRebarPanel
          settings={cfg.masonryRebar}
          result={masonryRebar}
          show3d={showMasonryRebar}
          onShow3d={setShowMasonryRebar}
          onChange={setC('masonryRebar')}
        />
        <RingPanel settings={cfg.ring} result={ring} show3d={showRing} onShow3d={setShowRing} onChange={setC('ring')} />
        {cfg.ring.enabled && (
          <RingFormworkPanel
            settings={cfg.ringFormwork}
            result={ringFormwork}
            uBlocks={cfg.ring.kind === 'u'}
            onSwitchToMonolith={() => setCfg((c) => ({ ...c, ring: { ...c.ring, kind: 'monolith' } }))}
            onChange={setC('ringFormwork')}
          />
        )}
        <FoundationPanel
          settings={cfg.foundation}
          result={foundation}
          onChange={setC('foundation')}
          seeThrough={slabSeeThrough}
          onSeeThrough={setSlabSeeThrough}
        />
        {cfg.foundation.enabled && (
          <FormworkPanel settings={cfg.formwork} result={formwork} onChange={setC('formwork')} />
        )}
        <BaseCoursePanel settings={cfg.baseCourse} result={baseCourse} onChange={setC('baseCourse')} />
        {cfg.foundation.enabled && (
          <RebarPanel
            settings={cfg.rebar}
            result={rebar}
            show3d={showRebar}
            onShow3d={setShowRebar}
            onChange={setC('rebar')}
          />
        )}

        <Panel id="params" title="Параметры кладки">
          <div className="grid2">
            <NumberField label="Высота кладки" value={cfg.height} onChange={setC('height')} min={50} max={20000} />
            <NumberField
              label="Чистый пол выше низа кладки"
              value={cfg.floorOffset}
              onChange={setC('floorOffset')}
              min={0}
              max={1000}
            />
          </div>
          <p className="muted small">
            Стяжка, утеплитель пола и т.п. Окна и двери задаются от чистого пола — поменяете это число, и все проёмы
            сдвинутся вместе.
          </p>
          <BlockSelect label="Блок для новых стен" value={cfg.defaultBlock} onChange={setC('defaultBlock')} />
          <BlockSelect label="Блок для перегородок" value={cfg.partitionBlock} onChange={setC('partitionBlock')} />
          {partitionsToUpdate > 0 && (
            <button type="button" className="wide" onClick={applyPartitionBlock}>
              Применить ко всем перегородкам ({partitionsToUpdate})
            </button>
          )}
          <div className="grid2">
            <NumberField label="Шов клея" value={cfg.joint} onChange={setC('joint')} min={0} max={20} step={0.5} />
            <NumberField label="Смещение рядов" value={cfg.bondOffset} onChange={setC('bondOffset')} min={0} max={2000} />
            <NumberField label="Мин. добор" value={cfg.minPiece} onChange={setC('minPiece')} min={20} max={1000} />
            <NumberField label="Запас" value={cfg.reservePct} onChange={setC('reservePct')} min={0} max={50} suffix="%" />
            <NumberField label="Опирание перемычки" value={cfg.lintelBearing} onChange={setC('lintelBearing')} min={0} max={1000} />
            <NumberField label="Длина U-блока" value={cfg.uBlockLength} onChange={setC('uBlockLength')} min={100} max={2000} />
          </div>
        </Panel>

        {customPresets.list.length > 0 && (
          <Panel id="presets" title="Мои шаблоны проёмов" summary={`${customPresets.list.length} шт`}>
            <ul className="preset-list">
              {customPresets.list.map((p) => (
                <li key={p.id}>
                  <span>
                    {p.name}
                    <small className="muted">
                      {' '}
                      {p.width}×{p.height}
                      {p.kind === 'window' ? `, низ ${p.sill}` : ''}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="icon"
                    aria-label="Удалить шаблон"
                    onClick={() => setCustomPresets((c) => ({ list: c.list.filter((x) => x.id !== p.id) }))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </aside>

      <main className="stage">
        <div className="toolbar">
          <div className="seg">
            {(
              [
                ['select', 'Выбор', 'V'],
                ['wall', 'Стена', 'W'],
                ['window', 'Окно', 'O'],
                ['door', 'Дверь', 'D'],
                ['slab', 'Плита', 'P'],
              ] as const
            ).map(([t, label, key]) => (
              <button key={t} type="button" className={tool === t ? 'on' : ''} onClick={() => setTool(t)} title={key}>
                {label}
              </button>
            ))}
          </div>
          {(tool === 'window' || tool === 'door') && (
            <select
              className="preset-select"
              value={placePreset.id}
              onChange={(e) => setActivePreset((a) => ({ ...a, [placeKind]: e.target.value }))}
            >
              <optgroup label="Стандартные">
                {allPresets
                  .filter((p) => p.kind === placeKind && !p.custom)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </optgroup>
              {allPresets.some((p) => p.kind === placeKind && p.custom) && (
                <optgroup label="Мои шаблоны">
                  {allPresets
                    .filter((p) => p.kind === placeKind && p.custom)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
          )}
          <div className="seg">
            <button type="button" onClick={history.undo} disabled={!history.canUndo} title="Ctrl+Z">
              ↶
            </button>
            <button type="button" onClick={history.redo} disabled={!history.canRedo} title="Ctrl+Y">
              ↷
            </button>
          </div>
          <button
            type="button"
            className={magnet.on ? 'on' : ''}
            onClick={() => setMagnet((m) => ({ on: !m.on }))}
            title="Магнит: длины стен кратны половине блока по наружному размеру — без кривых подрезок"
          >
            🧲 Магнит
          </button>
          <button type="button" onClick={() => setFitToken((t) => t + 1)}>
            Вписать
          </button>
          <button
            type="button"
            onClick={() => {
              if (walls.length && confirm('Удалить все стены и проёмы?')) {
                history.set(() => ({ walls: [], openings: [], slabs: [] }));
                setSelection(null);
              }
            }}
          >
            Очистить
          </button>
          <div className="spacer" />
          <div className="seg">
            {(
              [
                ['plan', 'План'],
                ['split', 'План + 3D'],
                ['3d', '3D'],
              ] as const
            ).map(([m, label]) => (
              <button key={m} type="button" className={viewMode === m ? 'on' : ''} onClick={() => setViewMode(m)}>
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="primary"
            onClick={downloadPdf}
            disabled={pdfBusy || walls.length === 0}
            title="Скачать смету по всем разделам в PDF"
          >
            {pdfBusy ? 'Формирую…' : '⬇ Смета PDF'}
          </button>
        </div>

        <div className={`panes ${viewMode}`}>
          {viewMode !== '3d' && (
            <div className="pane">
              <PlanEditor
                walls={walls}
                openings={openings}
                geometry={estimate.geometry}
                foundation={foundation}
                roles={roles}
                rooms={rooms}
                outerSide={outerSide}
                selection={selection}
                tool={tool}
                newWallThickness={cfg.defaultBlock.thickness}
                placeWidth={placePreset.width}
                fitToken={fitToken}
                onAddWall={addWall}
                onAddOpening={addOpening}
                slabs={slabs}
                onAddSlab={addSlab}
                onWallsPreview={setWallsDraft}
                onWallsCommit={(ws) => {
                  setWallsDraft(null);
                  history.set((p) => ({ ...p, walls: ws, openings: keepOpenings(p.walls, ws, p.openings) }));
                }}
                magnet={
                  magnet.on
                    ? { length: cfg.defaultBlock.length, thickness: cfg.defaultBlock.thickness, joint: cfg.joint }
                    : null
                }
                onOpeningPreview={setDraft}
                onOpeningCommit={(op) => {
                  setDraft(null);
                  if (op) updateOpening(op);
                }}
                onSelect={select}
                onMenu={openMenu}
              />
            </div>
          )}
          {viewMode !== 'plan' && (
            <div className="pane pane-3d">
              <Viewer3D
                blocks={estimate.blocks}
                geometry={estimate.geometry}
                openings={estimate.openings}
                openingData={openingData}
                foundation={foundation}
                rebarLines={showRebar && rebar ? rebar.lines : null}
                slabSeeThrough={slabSeeThrough}
                masonryLines={wallRebarLines}
                rings={estimate.rings}
                baseCourse={baseCourse}
                ringHeight={estimate.rings.length ? Math.max(...estimate.rings.map((r) => r.rect.y1)) - cfg.height : 0}
                height={cfg.height}
                maxRow={maxRow == null ? null : shownRows}
                selectedWallId={selection?.kind === 'wall' ? selection.id : null}
                selectedOpeningId={selection?.kind === 'opening' ? selection.id : null}
                fitToken={fitToken}
                limitsFor={limitsFor}
                onSelectWall={(id) => select({ kind: 'wall', id })}
                onSelectOpening={(id) => select({ kind: 'opening', id })}
                onWallMenu={(id, x, y) => openMenu({ kind: 'wall', id }, x, y)}
                onOpeningMenu={(id, x, y) => openMenu({ kind: 'opening', id }, x, y)}
                onOpeningDrag={setDraft}
                onOpeningDragEnd={(op) => {
                  setDraft(null);
                  if (op) updateOpening(op);
                }}
              />
              {rows > 0 && (
                <div className="row-slider">
                  <span>
                    Рядов: <strong>{shownRows}</strong> из {rows}
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={rows}
                    value={shownRows}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setMaxRow(v >= rows ? null : v);
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {menu && menuWall && (
        <ContextMenu key={`w${menuWall.id}`} x={menu.x} y={menu.y} onClose={closeMenu}>
          <WallPanel
            wall={menuWall}
            result={estimate.walls.find((w) => w.wallId === menuWall.id)}
            onLength={(len) => setWallLength(menuWall.id, len)}
            onBlock={(b) => updateWall(menuWall.id, (w) => ({ ...w, block: b }))}
            onRole={(role) => setWallRole(menuWall.id, role)}
            onDelete={() => deleteWall(menuWall.id)}
            onClose={closeMenu}
          />
        </ContextMenu>
      )}
      {menu && menuSlab && (
        <ContextMenu key={`s${menuSlab.id}`} x={menu.x} y={menu.y} onClose={closeMenu}>
          <SlabPanel
            slab={menuSlab}
            foundationOn={cfg.foundation.enabled}
            onChange={updateSlab}
            onDelete={() => deleteSlab(menuSlab.id)}
            onClose={closeMenu}
          />
        </ContextMenu>
      )}
      {menu && menuOpening && (
        <ContextMenu key={`o${menuOpening.id}`} x={menu.x} y={menu.y} onClose={closeMenu}>
          <OpeningPanel
            opening={menuOpening}
            result={estimate.openings.find((o) => o.id === menuOpening.id)}
            presets={allPresets}
            floorOffset={cfg.floorOffset}
            onChange={updateOpening}
            onAlignRows={() => updateOpening(alignToRows(menuOpening, limitsFor(menuOpening)))}
            onSavePreset={() => savePreset(menuOpening)}
            onDelete={() => deleteOpening(menuOpening.id)}
            onClose={closeMenu}
          />
        </ContextMenu>
      )}
    </div>
  );
}
