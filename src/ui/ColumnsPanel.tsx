import type { ColumnSettings, ColumnsResult } from '../core/columns';
import { NumberField } from './NumberField';
import { Panel } from './Panel';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });

interface Props {
  settings: ColumnSettings;
  result: ColumnsResult | null;
  count: number;
  onChange: (s: ColumnSettings) => void;
  onPlace: () => void;
}

export function ColumnsPanel({ settings: s, result: r, count, onChange, onPlace }: Props) {
  const set = (k: keyof ColumnSettings) => (v: number) => onChange({ ...s, [k]: v });
  return (
    <Panel
      id="columns"
      title="Колонны"
      className="results"
      summary={r ? `${count} шт · ${dec(2).format(r.concreteToBuyM3)} м³` : 'нет'}
    >
      {r ? (
        <>
          <div className="headline">
            <div>
              <span className="big">{count}</span>
              <span className="unit">кол. · {dec(2).format(r.concreteToBuyM3)} м³ бетона</span>
            </div>
          </div>
          <dl className="stats">
            {r.byDiameter.map((d) => (
              <Bar key={d.diameter} d={d.diameter} kg={d.kgToBuy} m={d.totalM} bars={d.stockBars} />
            ))}
            <dt>Опалубка</dt>
            <dd>{dec(1).format(r.formworkM2)} м²</dd>
          </dl>
        </>
      ) : (
        <p className="muted">Колонн нет. Инструмент «Колонна» (C) — клик на плане; в стене блоки под колонну вырезаются.</p>
      )}
      <button type="button" className="wide" onClick={onPlace}>
        Поставить колонну
      </button>
      <div className="grid2">
        <NumberField label="Размер новой" value={s.defaultSize} onChange={set('defaultSize')} min={100} max={1000} />
        <NumberField label="Продольных стержней" value={s.bars} onChange={set('bars')} min={4} max={16} suffix="шт" />
        <NumberField label="Ø продольной" value={s.barD} onChange={set('barD')} min={8} max={32} />
        <NumberField label="Ø хомутов" value={s.stirrupD} onChange={set('stirrupD')} min={4} max={12} />
        <NumberField label="Шаг хомутов" value={s.stirrupStep} onChange={set('stirrupStep')} min={50} max={500} />
        <NumberField label="Защитный слой" value={s.cover} onChange={set('cover')} min={15} max={60} />
        <NumberField label="Выпуски, в Ø" value={s.anchorD} onChange={set('anchorD')} min={0} max={80} suffix="d" />
        <NumberField label="Запас бетона" value={s.concreteReservePct} onChange={set('concreteReservePct')} min={0} max={30} suffix="%" />
      </div>
      <p className="muted small">
        Обычно: сечение 300×300 (в стене — по толщине стены), 4 стержня Ø12, хомуты Ø6 через 200 мм, выпуски по 40d в
        плиту и в армопояс, бетон В20–В25. Высота по умолчанию — как у кладки, сверху колонны связывает армопояс. В стене
        опалубка только с двух сторон.
      </p>
    </Panel>
  );
}

function Bar({ d, kg, m, bars }: { d: number; kg: number; m: number; bars: number }) {
  return (
    <>
      <dt>Арматура Ø{d}</dt>
      <dd>
        {dec(0).format(kg)} кг · {dec(0).format(m)} м · {bars} прут.
      </dd>
    </>
  );
}
