import type { RingCalc, RingSettings } from '../core/ring';
import { NumberField } from './NumberField';
import { Panel } from './Panel';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
const int = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

interface Props {
  settings: RingSettings;
  result: RingCalc | null;
  show3d: boolean;
  onShow3d: (v: boolean) => void;
  onChange: (s: RingSettings) => void;
}

export function RingPanel({ settings: s, result: r, show3d, onShow3d, onChange }: Props) {
  const set = (k: keyof RingSettings) => (v: number) => onChange({ ...s, [k]: v });

  return (
    <Panel
      id="ring"
      title="Армопояс"
      className="results"
      summary={s.enabled && r ? `${dec(2).format(r.concreteToBuyM3)} м³ · ${int.format(r.totalKgToBuy)} кг` : 'выкл'}
      actions={
        <label className="toggle">
          <input type="checkbox" checked={s.enabled} onChange={(e) => onChange({ ...s, enabled: e.target.checked })} />
          считать
        </label>
      }
    >
      {s.enabled && (
        <>
          <div className="seg full">
            <button type="button" className={s.kind === 'u' ? 'on' : ''} onClick={() => onChange({ ...s, kind: 'u' })}>
              Из U-блоков
            </button>
            <button
              type="button"
              className={s.kind === 'monolith' ? 'on' : ''}
              onClick={() => onChange({ ...s, kind: 'monolith' })}
            >
              Монолит в опалубке
            </button>
          </div>

          {r ? (
            <>
              <div className="headline">
                <div>
                  <span className="big">{dec(2).format(r.concreteToBuyM3)}</span>
                  <span className="unit">м³ бетона</span>
                </div>
              </div>
              <p className="muted">
                Длина {dec(1).format(r.lengthM)} м · с запасом {s.concreteReservePct}% · арматура {int.format(r.totalKgToBuy)} кг
                (с запасом {s.reservePct}%)
              </p>
              {s.kind === 'u' && <p className="muted">U-блоки армопояса — в панели «Газобетон и клей».</p>}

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
                {s.kind === 'monolith' && (
                  <>
                    <dt>Опалубка (2 стороны)</dt>
                    <dd>{dec(1).format(r.formworkM2)} м²</dd>
                  </>
                )}
              </dl>
              <label className="toggle check-row">
                <input type="checkbox" checked={show3d} onChange={(e) => onShow3d(e.target.checked)} />
                Показать арматуру армопояса в 3D
              </label>
            </>
          ) : (
            <p className="muted">Нет несущих стен — все стены помечены как перегородки.</p>
          )}

          <p className="muted small">
            Ставится на наружные и внутренние несущие стены. Внутренние стены по умолчанию — перегородки (без
            армопояса); несущую отметьте в меню стены (правый клик → «Тип стены»).
          </p>
          <div className="grid2">
            {s.kind === 'monolith' && (
              <NumberField label="Высота" value={s.height} onChange={set('height')} min={100} max={600} />
            )}
            <NumberField label="Продольных прутков" value={s.bars} onChange={set('bars')} min={2} max={8} suffix="шт" />
            <NumberField label="Их диаметр" value={s.barDiameter} onChange={set('barDiameter')} min={8} max={25} />
            <NumberField label="Хомуты, диаметр" value={s.stirrupDiameter} onChange={set('stirrupDiameter')} min={4} max={12} />
            <NumberField label="Хомуты, шаг" value={s.stirrupStep} onChange={set('stirrupStep')} min={100} max={800} />
            <NumberField label="Запас бетона" value={s.concreteReservePct} onChange={set('concreteReservePct')} min={0} max={30} suffix="%" />
            <NumberField label="Запас арматуры" value={s.reservePct} onChange={set('reservePct')} min={0} max={30} suffix="%" />
          </div>
          <p className="muted small">
            Обычно: армопояс высотой 200–250 мм (один ряд U-блоков) поверх всех несущих стен под перекрытие или
            мауэрлат; 4 прутка Ø10–12 (А500С), хомуты Ø6–8 шагом 300–400; в углах прутки заводят внахлёст 40 диаметров;
            бетон В20 (М250). Монолит в опалубке снаружи обычно утепляют (ЭППС 50 мм), здесь это не учитывается.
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
