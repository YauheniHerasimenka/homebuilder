import { Panel } from './Panel';
import type { MasonryRebarResult, MasonryRebarSettings } from '../core/masonryRebar';
import { NumberField } from './NumberField';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
const int = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

interface Props {
  settings: MasonryRebarSettings;
  result: MasonryRebarResult | null;
  show3d: boolean;
  onShow3d: (v: boolean) => void;
  onChange: (s: MasonryRebarSettings) => void;
}

export function MasonryRebarPanel({ settings: s, result: r, show3d, onShow3d, onChange }: Props) {
  const set = (k: keyof MasonryRebarSettings) => (v: number) => onChange({ ...s, [k]: v });

  return (
    <Panel
      id="masonryRebar"
      title="Армирование кладки"
      className="results"
      summary={s.enabled && r ? `${int.format(r.totalKgToBuy)} кг` : 'выкл'}
      actions={
        <label className="toggle">
          <input type="checkbox" checked={s.enabled} onChange={(e) => onChange({ ...s, enabled: e.target.checked })} />
          считать
        </label>
      }
    >

      {s.enabled && (
        <>
          {r ? (
            <>
              <div className="headline">
                <div>
                  <span className="big">{int.format(r.totalKgToBuy)}</span>
                  <span className="unit">кг арматуры</span>
                </div>
              </div>
              <p className="muted">
                С запасом {s.reservePct}% · армируются ряды {r.reinforcedRows.map((x) => x + 1).join(', ') || '—'}
                {s.underWindows ? ' + подоконные' : ''}
              </p>

              {r.byDiameter.map((d) => (
                <div key={d.diameter} className="group">
                  <div className="group-head">
                    <strong>Ø{d.diameter}</strong>
                    <span>
                      <b>{int.format(d.stockBars)}</b> прут. по {dec(1).format(s.stockLength / 1000)} м · {int.format(d.kgToBuy)} кг
                    </span>
                  </div>
                </div>
              ))}

              <dl className="stats">
                {r.items.map((it) => (
                  <Item key={it.name} name={it.name} d={it.diameter} count={it.count} m={it.totalM} kg={it.kg} />
                ))}
                <dt>Штробы под арматуру</dt>
                <dd>{dec(1).format(r.grooveM)} м</dd>
                {r.lintelConcreteM3 > 0 && (
                  <>
                    <dt>Бетон в U-блоки перемычек</dt>
                    <dd>≈ {dec(2).format(r.lintelConcreteM3)} м³</dd>
                  </>
                )}
              </dl>
              <label className="toggle check-row">
                <input type="checkbox" checked={show3d} onChange={(e) => onShow3d(e.target.checked)} />
                Показать армирование в 3D (блоки станут прозрачными)
              </label>
            </>
          ) : (
            <p className="muted">Нарисуйте стены.</p>
          )}

          <div className="grid2">
            <NumberField label="Диаметр в штробах" value={s.diameter} onChange={set('diameter')} min={6} max={16} />
            <NumberField label="Каждый N-й ряд" value={s.everyNthRow} onChange={set('everyNthRow')} min={1} max={10} suffix="" />
            <NumberField label="2 прутка от толщины" value={s.twoBarsFrom} onChange={set('twoBarsFrom')} min={50} max={1000} />
            <NumberField label="Запас" value={s.reservePct} onChange={set('reservePct')} min={0} max={30} suffix="%" />
          </div>

          <label className="toggle check-row">
            <input
              type="checkbox"
              checked={s.underWindows}
              onChange={(e) => onChange({ ...s, underWindows: e.target.checked })}
            />
            Армировать ряд под окнами
          </label>
          {s.underWindows && (
            <div className="grid2">
              <NumberField label="Заход за край окна" value={s.windowExt} onChange={set('windowExt')} min={0} max={2000} />
            </div>
          )}

          <h3 className="sub">Перемычки из U-блоков</h3>
          <div className="grid2">
            <NumberField label="Прутков" value={s.lintelBars} onChange={set('lintelBars')} min={1} max={6} suffix="шт" />
            <NumberField label="Диаметр" value={s.lintelDiameter} onChange={set('lintelDiameter')} min={6} max={25} />
          </div>

          <p className="muted small">
            Типично для газобетона: первый ряд и каждый 4-й — два прутка Ø8 (А500С / А-III) в штробах на 60 мм от граней,
            штробы заполняют клеем; ряд под окнами — с заходом 500–900 мм за края проёма; в U-блоках перемычек — 2 прутка
            Ø10–12 снизу, полость заливают бетоном.
          </p>
        </>
      )}
    </Panel>
  );
}

function Item({ name, d, count, m, kg }: { name: string; d: number; count: number; m: number; kg: number }) {
  return (
    <>
      <dt>
        {name} <small>Ø{d}</small>
      </dt>
      <dd>
        {int.format(count)} шт · {dec(1).format(m)} м · {int.format(kg)} кг
      </dd>
    </>
  );
}
