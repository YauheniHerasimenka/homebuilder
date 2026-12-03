import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { BaseCourseResult, BaseCourseSettings } from '../core/baseCourse';
import type { ProjectEstimate } from '../core/estimate';
import type { ScreedResult, ScreedSettings } from '../core/screed';
import type { HeatingResult, HeatingSettings } from '../core/heating';
import type { ColumnSettings, ColumnsResult } from '../core/columns';
import type { MauerlatResult, MauerlatSettings } from '../core/mauerlat';
import type { FormworkResult, FormworkSettings, RingFormworkResult, RingFormworkSettings } from '../core/formwork';
import type { FoundationResult, FoundationSettings } from '../core/foundation';
import type { MasonryRebarResult, MasonryRebarSettings } from '../core/masonryRebar';
import type { RebarDiameter, RebarResult, RebarSettings } from '../core/rebar';
import type { RingCalc, RingSettings } from '../core/ring';
import type { Room } from '../core/rooms';

export interface EstimateBundle {
  projectName?: string;
  height: number;
  floorOffset: number;
  reservePct: number;
  glueBagKg: number;
  estimate: ProjectEstimate;
  rooms: Room[];
  foundation: { settings: FoundationSettings; result: FoundationResult | null };
  formwork: { settings: FormworkSettings; result: FormworkResult | null };
  slabRebar: { settings: RebarSettings; result: RebarResult | null };
  baseCourse: { settings: BaseCourseSettings; result: BaseCourseResult | null };
  masonryRebar: { settings: MasonryRebarSettings; result: MasonryRebarResult | null };
  ring: { settings: RingSettings; result: RingCalc | null };
  ringFormwork: { settings: RingFormworkSettings; result: RingFormworkResult | null };
  screed?: { settings: ScreedSettings; result: ScreedResult | null };
  heating?: { settings: HeatingSettings; result: HeatingResult; pipeDiameter: number };
  columns?: { settings: ColumnSettings; result: ColumnsResult; count: number };
  mauerlat?: { settings: MauerlatSettings; result: MauerlatResult };
}

const nf = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
const n0 = (v: number) => nf(0).format(v);
const n1 = (v: number) => nf(1).format(v);
const n2 = (v: number) => nf(2).format(v);

type Row = [string, string, string, string?];

function table(rows: Row[], head: Row = ['Наименование', 'Кол-во', 'Ед.', 'Примечание']): Content {
  return {
    table: {
      headerRows: 1,
      widths: ['*', 'auto', 'auto', '*'],
      body: [
        head.map((h) => ({ text: h ?? '', style: 'th' })),
        ...rows.map((r): TableCell[] => {
          const sub = r[0].startsWith('  ');
          return [
            sub ? { text: r[0].trim(), style: 'note', margin: [10, 0, 0, 0] as [number, number, number, number] } : r[0],
            { text: r[1], alignment: 'right' as const, style: sub ? 'note' : undefined },
            sub ? { text: r[2], style: 'note' } : r[2],
            { text: r[3] ?? '', style: 'note' },
          ];
        }),
      ],
    },
    layout: 'lightHorizontalLines',
    margin: [0, 2, 0, 10],
  };
}

const h2 = (text: string): Content => ({ text, style: 'h2' });

/** Раздел: заголовок + таблица, не разрываются между страницами. */
const section = (title: string, rows: Row[]): Content => ({ stack: [h2(title), table(rows)], unbreakable: true });

/** Сложить арматуру одного диаметра из разных разделов. */
function mergeRebar(lists: (RebarDiameter[] | undefined)[], stockLength: number) {
  const m = new Map<number, { kg: number; bars: number }>();
  for (const list of lists) {
    for (const d of list ?? []) {
      const cur = m.get(d.diameter) ?? { kg: 0, bars: 0 };
      cur.kg += d.kgToBuy;
      cur.bars += d.stockBars;
      m.set(d.diameter, cur);
    }
  }
  return [...m.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([d, v]): Row => [`Арматура Ø${d}`, n0(v.kg), 'кг', `${n0(v.bars)} прут. по ${n1(stockLength / 1000)} м`]);
}

export function buildEstimateDoc(b: EstimateBundle): TDocumentDefinitions {
  const e = b.estimate;
  const f = b.foundation.settings.enabled ? b.foundation.result : null;
  const fw = f && b.formwork.settings.enabled ? b.formwork.result : null;
  const sr = f && b.slabRebar.settings.enabled ? b.slabRebar.result : null;
  const bc = b.baseCourse.result;
  const mr = b.masonryRebar.settings.enabled ? b.masonryRebar.result : null;
  const ring = b.ring.settings.enabled ? b.ring.result : null;
  const rfw = ring && b.ring.settings.kind === 'monolith' && b.ringFormwork.settings.enabled ? b.ringFormwork.result : null;

  const wallsM = e.walls.reduce((a, w) => a + w.axisLength, 0) / 1000;
  const date = new Date().toLocaleDateString('ru-RU');

  // ---------- сводная ведомость
  const summary: Row[] = [];
  for (const g of e.groups) {
    summary.push([`${g.label} мм`, n0(g.toBuy), 'шт', `${n2(g.toBuyVolumeM3)} м³, запас ${b.reservePct}%`]);
  }
  if (e.totals.glueKg > 0) {
    summary.push(['Клей для газобетона', n0(e.totals.glueBags), 'меш.', `${n0(e.totals.glueKg)} кг, мешок ${b.glueBagKg} кг`]);
  }
  if (bc && b.baseCourse.settings.mortar) {
    summary.push(['Цементно-песчаная смесь (первый ряд)', n0(bc.mortarBags), 'меш.', `${n0(bc.mortarKg)} кг, мешок ${b.baseCourse.settings.mortarBagKg} кг`]);
  }
  const concreteParts: string[] = [];
  let concrete = 0;
  if (f) {
    concrete += f.concreteToBuyM3;
    concreteParts.push(`плита ${n2(f.concreteToBuyM3)}`);
  }
  if (ring) {
    concrete += ring.concreteToBuyM3;
    concreteParts.push(`армопояс ${n2(ring.concreteToBuyM3)}`);
  }
  if (mr && mr.lintelConcreteM3 > 0) {
    concrete += mr.lintelConcreteM3;
    concreteParts.push(`перемычки ${n2(mr.lintelConcreteM3)}`);
  }
  if (b.mauerlat) {
    const { settings: ms, result: mr2 } = b.mauerlat;
    summary.push([`Мауэрлат: ${mr2.pieceLabel}`, n0(mr2.pieces), 'шт', `${n2(mr2.volumeM3)} м³`]);
    summary.push([`Шпилька М${ms.studD}`, n0(mr2.studRods), 'шт', `по ${ms.studStock} мм, нарезать ${mr2.studs} × ${mr2.studLength} мм`]);
  }
  if (b.columns) {
    concrete += b.columns.result.concreteToBuyM3;
    concreteParts.push(`колонны ${n2(b.columns.result.concreteToBuyM3)}`);
  }
  if (concrete > 0) summary.push(['Бетон', n2(concrete), 'м³', concreteParts.join(' + ')]);
  if (f && b.foundation.settings.cushionEnabled) {
    summary.push(['Песчано-щебёночная смесь (подушка)', n1(f.cushionToBuyM3), 'м³', 'с учётом уплотнения']);
  }
  summary.push(
    ...mergeRebar([sr?.byDiameter, mr?.byDiameter, ring?.byDiameter, b.columns?.result.byDiameter], b.slabRebar.settings.stockLength),
  );
  if (sr) summary.push(['Проволока вязальная', n1(sr.wireKg), 'кг', 'для сеток плиты']);
  const sc = b.screed?.result;
  const ss = b.screed?.settings;
  if (sc && ss) {
    summary.push(['ЦПС М300 для стяжки', n0(sc.bags), 'меш.', `${n0(sc.mixKg)} кг, ${n2(sc.volumeToBuyM3)} м³`]);
    if (b.heating) {
      const h = b.heating;
      summary.push([`Труба тёплого пола Ø${h.pipeDiameter}`, n0(h.result.totalM), 'м', `${h.result.coils} бухт. по ${h.settings.coilM} м`]);
      summary.push(['Коллектор тёплого пола', '1', 'шт', `на ${h.result.outputs} вых.`]);
    }
    if (ss.insulation) summary.push([`Утеплитель пола ${ss.insulationThickness} мм`, n0(sc.insulationSheets), 'л.', `${ss.sheetLength}×${ss.sheetWidth}, ${n2(sc.insulationM3)} м³`]);
  }
  const lumber = (fw?.lumberM3 ?? 0) + (rfw?.lumberM3 ?? 0);
  if (lumber > 0) summary.push(['Пиломатериал (доска + брусок)', n2(lumber), 'м³', 'опалубка']);
  const sheets = (fw?.sheets ?? 0) + (rfw?.sheets ?? 0);
  if (sheets > 0) summary.push(['Фанера / ОСП', n0(sheets), 'л.', 'опалубка']);
  const screws = (fw?.screws ?? 0) + (rfw?.screws ?? 0);
  if (screws > 0) summary.push(['Саморезы / гвозди', n0(screws), 'шт', 'ориентировочно']);
  if (bc && b.baseCourse.settings.waterproofing) {
    summary.push([
      'Гидроизоляция рулонная',
      n0(bc.rolls),
      'рул.',
      `${n0(b.baseCourse.settings.rollWidth)}×${n0(b.baseCourse.settings.rollLength)} мм, ${n1(bc.waterproofAreaM2)} м²`,
    ]);
  }
  if (e.totals.anchors > 0) summary.push(['Гибкие связи (анкеры) в примыканиях', n0(e.totals.anchors), 'шт', 'через ряд']);

  // ---------- разделы
  const sections: Content[] = [];

  if (b.rooms.length) {
    const total = b.rooms.reduce((a, r) => a + r.areaM2, 0);
    const rows: Row[] = b.rooms.map((r): Row => [`Помещение ${r.id}`, n1(r.areaM2), 'м²', '']);
    rows.push(['Итого площадь комнат', n1(total), 'м²', 'по внутренним граням стен']);
    sections.push(section('Помещения', rows));
  }

  if (sc && ss) {
    const rows: Row[] = [
      ['Стяжка', n2(sc.volumeToBuyM3), 'м³', `${n1(sc.areaM2)} м², слой ${sc.thickness} мм${ss.heated ? ` (труба Ø${ss.pipeDiameter} + ${ss.coverAbovePipe} мм)` : ''}, запас ${ss.reservePct}%`],
      ['ЦПС М300, сухая смесь', n0(sc.bags), 'меш.', `${n0(sc.mixKg)} кг, мешок ${ss.bagKg} кг`],
      ['Фиброволокно', n1(sc.fiberKg), 'кг', ''],
    ];
    if (ss.insulation) rows.push([`Утеплитель ${ss.insulationThickness} мм`, n0(sc.insulationSheets), 'л.', `${n1(sc.insulationM2)} м², ${n2(sc.insulationM3)} м³`]);
    if (ss.film) rows.push(['Плёнка 200 мкм', n1(sc.filmM2), 'м²', 'с нахлёстами и заводом на стены']);
    if (ss.damper) rows.push(['Демпферная лента', n1(sc.damperM), 'м', `${sc.damperRolls} рул. по ${ss.damperRollM} м`]);
    if (ss.heated && ss.mesh) rows.push(['Сетка под трубы', n0(sc.meshCards), 'карт', `${ss.meshLength}×${ss.meshWidth}`]);
    sections.push(section(`Пол: утеплитель и стяжка (пирог ${sc.buildUp} мм)`, rows));
  }

  if (b.mauerlat) {
    const { settings: ms, result: m } = b.mauerlat;
    const rows: Row[] = [
      [m.pieceLabel, n0(m.pieces), 'шт', `${n1(m.lengthM)} м по периметру, ${n2(m.volumeM3)} м³, запас ${ms.reservePct}%`],
      [`Шпилька М${ms.studD}`, n0(m.studs), 'шт', `по ${m.studLength} мм (${m.studRods} шп. по ${ms.studStock} мм), шаг ${ms.studStep}`],
      ['Гайки', n0(m.nuts), 'шт', ''],
      ['Шайбы широкие', n0(m.washers), 'шт', ''],
    ];
    if (ms.kind === 'boards') rows.push(['Гвозди/саморезы для сшивки досок', n0(m.fasteners), 'шт', `через ${ms.fastenerStep} мм`]);
    if (ms.waterproofing) rows.push(['Гидроизоляция под мауэрлат', n1(m.wpLengthM), 'м', `${m.wpRolls} рул.`]);
    if (ms.antiseptic) rows.push(['Антисептик', n1(m.antisepticL), 'л', '']);
    sections.push(section(`Мауэрлат (${ms.kind === 'beam' ? 'брус' : `${ms.boards} доски`} ${m.width}×${m.height})`, rows));
  }

  if (b.columns) {
    const { settings: cs, result: cr, count } = b.columns;
    const rows: Row[] = [
      ['Бетон', n2(cr.concreteToBuyM3), 'м³', `${count} шт, запас ${cs.concreteReservePct}%`],
      ...cr.byDiameter.map((d): Row => [`Арматура Ø${d.diameter}`, n0(d.kgToBuy), 'кг', `${n0(d.totalM)} м, ${n0(d.stockBars)} прут.`]),
      ['Опалубка', n1(cr.formworkM2), 'м²', 'в стене — две стороны'],
      ...cr.items.map((i): Row => [`  колонна ${i.id}`, n0(i.height), 'мм', i.wallId != null ? `в стене ${i.wallId}` : 'отдельно']),
    ];
    sections.push(section(`Колонны (${cs.bars}Ø${cs.barD}, хомуты Ø${cs.stirrupD} через ${cs.stirrupStep})`, rows));
  }

  if (b.heating) {
    const { settings: hs, result: hr, pipeDiameter } = b.heating;
    const rows: Row[] = [
      [`Труба Ø${pipeDiameter}`, n0(hr.totalM), 'м', `${hr.coils} бухт. по ${hs.coilM} м, шаг ${hs.step} мм`],
      ...hr.loops.map((l): Row => [`  петля ${l.n} (пом. ${l.roomId})`, n1(l.totalM), 'м', `подводка ${n1(l.leadM)} м`]),
      ['Коллектор', '1', 'шт', `на ${hr.outputs} вых.`],
      [`Евроконусы Ø${pipeDiameter}`, n0(hr.euroconus), 'шт', ''],
      ['Крепёж трубы к сетке', n0(hr.clips), 'шт', `через ${hs.clipStep} мм`],
    ];
    sections.push(section('Тёплый пол — трубы', rows));
  }

  if (f) {
    const fs = b.foundation.settings;
    const rows: Row[] = [
      ['Бетон', n2(f.concreteToBuyM3), 'м³', `без запаса ${n2(f.concreteM3)}, запас ${fs.reservePct}%`],
      ['Площадь плиты', n1(f.areaM2), 'м²', `толщина ${fs.thickness} мм`],
      ['Верх / низ плиты от земли', `${f.top} / ${f.bottom}`, 'мм', ''],
      ['Периметр', n1(f.perimeterM), 'м', ''],
      ['Выемка грунта', n1(f.excavationM3), 'м³', ''],
    ];
    if (fs.cushionEnabled) rows.push(['Подушка', n1(f.cushionM3), 'м³', `толщина ${fs.cushion} мм`]);
    sections.push(section('Фундамент — монолитная плита', rows));
  }

  if (fw) {
    const s = b.formwork.settings;
    const rows: Row[] =
      s.material === 'board'
        ? [[`Доска ${s.boardThickness}×${s.boardWidth}×${s.boardLength}`, n0(fw.boards), 'шт', `${fw.boardRows} ряда, ${n2(fw.boardsM3)} м³`]]
        : [[`Лист ${s.sheetLength}×${s.sheetWidth}×${s.sheetThickness}`, n0(fw.sheets), 'л.', `${fw.strips} полос по ${fw.stripsPerSheet} из листа`]];
    rows.push(
      [`Колья ${s.barSection}×${s.barSection}`, n0(fw.stakes), 'шт', `по ${fw.stakeLength} мм`],
      ['Подкосы', n0(fw.braces), 'шт', `по ${fw.braceLength} мм`],
      ['Колышки-упоры', n0(fw.pegs), 'шт', `по ${fw.pegLength} мм`],
      ['Брусок всего', n2(fw.barM3), 'м³', `${n0(fw.barM)} м`],
      ['Саморезы / гвозди', n0(fw.screws), 'шт', 'ориентировочно'],
    );
    sections.push(section(`Опалубка плиты (периметр ${n1(fw.perimeterM)} м, щит ${fw.height} мм)`, rows));
  }

  if (sr) {
    const rows: Row[] = sr.items.map((i) => [`${i.name} Ø${i.diameter}`, n0(i.kg), 'кг', `${n0(i.count)} шт, ${n0(i.totalM)} м`]);
    rows.push(...sr.byDiameter.map((d): Row => [`Итого Ø${d.diameter} к покупке`, n0(d.kgToBuy), 'кг', `${n0(d.stockBars)} прут.`]));
    rows.push(['Проволока вязальная', n1(sr.wireKg), 'кг', `${n0(sr.knots)} узлов`]);
    sections.push(section('Арматура плиты', rows));
  }

  if (bc) {
    const s = b.baseCourse.settings;
    const rows: Row[] = [];
    if (s.waterproofing) {
      rows.push(['Гидроизоляция рулонная', n0(bc.rolls), 'рул.', `${s.layers} слоя, ${n1(bc.waterproofAreaM2)} м² с нахлёстами`]);
      for (const g of bc.strips) rows.push([`  полоса ${g.width} мм`, n1(g.lengthM), 'м', `${g.stripsPerRoll} полосы из рулона`]);
    }
    if (s.mortar) {
      rows.push(['Раствор под первый ряд', n2(bc.mortarM3), 'м³', `слой ${s.mortarThickness} мм`]);
      rows.push(['ЦПС, сухая смесь', n0(bc.mortarBags), 'меш.', `${n0(bc.mortarKg)} кг`]);
    }
    if (rows.length) sections.push(section('Гидроизоляция и первый ряд', rows));
  }

  if (e.groups.length) {
    const rows: Row[] = [];
    for (const g of e.groups) {
      rows.push([`${g.label} мм`, n0(g.toBuy), 'шт', `${n2(g.toBuyVolumeM3)} м³`]);
      rows.push(['  целых в кладке / доборов', `${n0(g.whole)} / ${n0(g.cutFromNew + g.cutFromOffcut)}`, 'шт', `из обрезков ${n0(g.cutFromOffcut)}, отход ${n1(g.wastePct)}%`]);
    }
    rows.push(['Клей', n0(e.totals.glueBags), 'меш.', `${n0(e.totals.glueKg)} кг`]);
    if (e.totals.anchors > 0) rows.push(['Гибкие связи (анкеры)', n0(e.totals.anchors), 'шт', 'примыкания без перевязки']);
    sections.push(section(`Кладка (стены ${n1(wallsM)} м по осям, высота ${b.height} мм)`, rows));
  }

  if (mr) {
    const rows: Row[] = mr.items.map((i) => [`${i.name} Ø${i.diameter}`, n0(i.kg), 'кг', `${n0(i.count)} шт, ${n1(i.totalM)} м`]);
    rows.push(...mr.byDiameter.map((d): Row => [`Итого Ø${d.diameter} к покупке`, n0(d.kgToBuy), 'кг', `${n0(d.stockBars)} прут.`]));
    rows.push(['Штробы', n1(mr.grooveM), 'м', `ряды ${mr.reinforcedRows.map((r) => r + 1).join(', ')}`]);
    if (mr.lintelConcreteM3 > 0) rows.push(['Бетон в U-блоки перемычек', n2(mr.lintelConcreteM3), 'м³', '']);
    sections.push(section('Армирование кладки и перемычек', rows));
  }

  if (ring) {
    const s = b.ring.settings;
    const rows: Row[] = [
      ['Бетон', n2(ring.concreteToBuyM3), 'м³', `${s.kind === 'u' ? 'в U-блоки' : 'монолит'}, длина ${n1(ring.lengthM)} м`],
      ...ring.items.map((i): Row => [`${i.name} Ø${i.diameter}`, n0(i.kg), 'кг', `${n0(i.count)} шт, ${n1(i.totalM)} м`]),
      ...ring.byDiameter.map((d): Row => [`Итого Ø${d.diameter} к покупке`, n0(d.kgToBuy), 'кг', `${n0(d.stockBars)} прут.`]),
    ];
    if (s.kind === 'u') rows.push(['U-блоки армопояса', '—', '', 'учтены в разделе «Кладка»']);
    sections.push(section('Армопояс', rows));
  }

  if (rfw) {
    const s = b.ringFormwork.settings;
    const rows: Row[] =
      s.material === 'board'
        ? [[`Доска ${s.boardThickness}×${s.boardWidth}×${s.boardLength}`, n0(rfw.boards), 'шт', `${rfw.boardRows} ряда, ${n2(rfw.boardsM3)} м³`]]
        : [[`Лист ${s.sheetLength}×${s.sheetWidth}×${s.sheetThickness}`, n0(rfw.sheets), 'л.', `${rfw.strips} полос`]];
    rows.push(
      [`Стойки ${s.barSection}×${s.barSection}`, n0(rfw.posts), 'шт', `по ${rfw.postLength} мм`],
      ['Стяжки поверху', n0(rfw.ties), 'шт', `по ${rfw.tieLength} мм`],
      ['Брусок всего', n2(rfw.barM3), 'м³', `${n0(rfw.barM)} м`],
      ['Саморезы / гвозди', n0(rfw.screws), 'шт', 'ориентировочно'],
    );
    sections.push(section('Опалубка армопояса', rows));
  }

  const warnings = [...e.warnings, ...(f?.warnings ?? [])];

  return {
    pageSize: 'A4',
    pageMargins: [36, 40, 36, 40],
    info: { title: b.projectName ? `Смета — ${b.projectName}` : 'Смета материалов' },
    defaultStyle: { font: 'Roboto', fontSize: 9 },
    styles: {
      h1: { fontSize: 16, bold: true, margin: [0, 0, 0, 2] },
      h2: { fontSize: 11, bold: true, margin: [0, 8, 0, 2] },
      th: { bold: true, fontSize: 8, color: '#555555' },
      note: { fontSize: 8, color: '#666666' },
      muted: { fontSize: 8, color: '#777777' },
    },
    footer: (page, pages) => ({
      text: `HomeBuilder · ${date} · стр. ${page} из ${pages}`,
      style: 'muted',
      alignment: 'center',
      margin: [0, 10, 0, 0],
    }),
    content: [
      { text: b.projectName ? `Смета материалов — ${b.projectName}` : 'Смета материалов', style: 'h1' },
      {
        text:
          `${date} · стен ${e.walls.length} (${n1(wallsM)} м по осям) · высота кладки ${b.height} мм · ` +
          `окон ${e.totals.windows}, дверей ${e.totals.doors}` +
          (b.rooms.length ? ` · площадь комнат ${n1(b.rooms.reduce((a, r) => a + r.areaM2, 0))} м²` : ''),
        style: 'muted',
        margin: [0, 0, 0, 8],
      },
      h2('Сводная ведомость к закупке'),
      table(summary),
      ...sections,
      ...(warnings.length
        ? [h2('Замечания расчёта'), { ul: warnings, style: 'note' } as Content]
        : []),
      {
        text:
          'Расчёт ориентировочный: количества получены по раскладке блоков, типовым схемам армирования и опалубки и ' +
          'указанным запасам. Конструктивные решения (толщина плиты, армирование) уточняйте по проекту.',
        style: 'muted',
        margin: [0, 12, 0, 0],
      },
    ],
  };
}

/** Собрать и скачать PDF. pdfmake со шрифтами грузится только по нажатию. */
export async function downloadEstimatePdf(b: EstimateBundle) {
  const [{ default: pdfMake }, fonts] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  // vfs_fonts в разных версиях экспортирует шрифты по-разному
  const f = fonts as unknown as { default?: Record<string, unknown>; pdfMake?: { vfs: Record<string, string> } };
  const vfs =
    f.pdfMake?.vfs ??
    (f.default as { pdfMake?: { vfs: Record<string, string> } } | undefined)?.pdfMake?.vfs ??
    (f.default as Record<string, string> | undefined) ??
    (fonts as unknown as Record<string, string>);
  (pdfMake as unknown as { vfs: Record<string, string> }).vfs = vfs;
  const date = new Date().toISOString().slice(0, 10);
  const name = b.projectName ? `-${b.projectName.replace(/[\\/:*?"<>|]+/g, '_').trim()}` : '';
  pdfMake.createPdf(buildEstimateDoc(b)).download(`smeta${name}-${date}.pdf`);
}
