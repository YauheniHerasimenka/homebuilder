/** Все линейные размеры в ядре — в миллиметрах. */

export interface BlockSize {
  length: number;
  height: number;
  thickness: number;
}

export interface BlockType extends BlockSize {
  id: string;
  name: string;
}

export interface Point {
  x: number;
  y: number;
}

/** Тип стены: наружная, внутренняя несущая, перегородка */
export type WallRole = 'exterior' | 'bearing' | 'partition';

/** Стена на плане: отрезок по оси (a → b) и блок, из которого она кладётся. */
export interface Wall {
  id: number;
  a: Point;
  b: Point;
  block: BlockSize;
  /** Тип стены; не задан — определяется автоматически (по контуру дома: наружная или перегородка) */
  role?: WallRole;
}

export type OpeningKind = 'window' | 'door';

/**
 * Проём в стене. Положение — по оси стены от её начальной точки (a).
 * Высоты — от уровня чистого пола (он задаётся для проекта относительно низа кладки).
 */
export interface Opening {
  id: number;
  wallId: number;
  kind: OpeningKind;
  /** Отступ ближнего к точке a края проёма от точки a по оси, мм */
  offset: number;
  width: number;
  /** Окно — высота проёма; дверь — высота от чистого пола (проём идёт до низа кладки) */
  height: number;
  /** Низ окна от чистого пола, мм (для двери не используется) */
  sill: number;
}

export interface OpeningPreset {
  id: string;
  kind: OpeningKind;
  name: string;
  width: number;
  height: number;
  sill: number;
  custom?: boolean;
}

/** Дополнительный участок плиты фундамента (терраса, крыльцо), прямоугольник на плане, мм */
export interface SlabArea {
  id: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type SketchStyle = 'dash' | 'dashdot' | 'solid';

/** Линия-эскиз на плане (разметка «что куда»), в расчёт не входит */
export interface SketchLine {
  id: number;
  a: Point;
  b: Point;
  style: SketchStyle;
}

/** Монолитная колонна: центр и сечение на плане, мм; высота null — как у кладки */
export interface Column {
  id: number;
  x: number;
  y: number;
  w: number;
  d: number;
  height?: number | null;
}

/** Свои цвета объектов в 3D (не заданы — по умолчанию) */
export interface SceneColors {
  walls?: Record<number, string>;
  openings?: Record<number, string>;
  columns?: Record<number, string>;
  uBlock?: string;
  foundation?: string;
  cushion?: string;
  waterproof?: string;
  mortar?: string;
  insulation?: string;
  screed?: string;
  ring?: string;
  mauerlat?: string;
}

export interface Project {
  walls: Wall[];
  openings: Opening[];
  slabs?: SlabArea[];
  lines?: SketchLine[];
  /** Коллектор тёплого пола на плане */
  collector?: Point | null;
  /** Помещения без тёплого пола — по точке внутри помещения (номера комнат пересчитываются) */
  noHeating?: Point[];
  columns?: Column[];
  colors?: SceneColors;
  /** Мауэрлат, нарисованный вручную (добавляется к периметру) */
  mauerlatSegs?: { id: number; a: Point; b: Point }[];
}

export interface WallInput {
  /** Длина стены, мм */
  length: number;
  /** Высота кладки, мм */
  height: number;
  block: BlockSize;
}

export interface LayoutSettings {
  /** Толщина клеевого шва, мм (и горизонтального, и вертикального) */
  joint: number;
  /** Смещение (перевязка) нечётных рядов, мм */
  bondOffset: number;
  /** Минимальная длина доборного куска в кладке и полезного обрезка, мм */
  minPiece: number;
  /** Запас на бой/брак, % */
  reservePct: number;
  /** Расход клея, кг на 1 м² шва на 1 мм толщины */
  glueKgPerM2PerMm: number;
  /** Масса мешка клея, кг */
  glueBagKg: number;
  /** Опирание перемычки на кладку с каждой стороны, мм */
  lintelBearing: number;
  /** Длина U-блока, мм (высота и толщина — как у блока стены) */
  uBlockLength: number;
}

export type PieceKind = 'whole' | 'cut-new' | 'cut-offcut';

/** block — стеновой блок; u — U-блок перемычки */
export type Material = 'block' | 'u';

export interface PlacedBlock {
  id: number;
  wallId: number;
  row: number;
  /** Начало куска вдоль стены (от её эффективного начала) и низ куска, мм */
  x: number;
  y: number;
  length: number;
  height: number;
  thickness: number;
  /** whole — целый блок; cut-new — отрезан от нового блока; cut-offcut — взят из обрезка */
  kind: PieceKind;
  material: Material;
  /** Номер исходного (покупного) блока, из которого получен кусок */
  stock: number;
}
