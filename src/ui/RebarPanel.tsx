import { Panel } from './Panel';
import type { RebarResult, RebarSettings } from '../core/rebar';
import { NumberField } from './NumberField';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
const int = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

interface Props {
  settings: RebarSettings;
  result: RebarResult | null;
  show3d: boolean;
  onShow3d: (v: boolean) => void;
  onChange: (s: RebarSettings) => void;
}

export function RebarPanel({ settings: rs, result: r, show3d, onShow3d, onChange }: Props) {
  const set = (k: keyof RebarSettings) => (v: number) => onChange({ ...rs, [k]: v });

  return (
    <Panel
      id="rebar"
      title="Арматура плиты"
      className="results"
      summary={rs.enabled && r ? `${dec(2).format(r.totalKgToBuy / 1000)} т` : 'выкл'}
      actions={
        <label className="toggle">
          <input type="checkbox" checked={rs.enabled} onChange={(e) => onChange({ ...rs, enabled: e.target.checked })} />
          считать
        </label>
      }
    >

      {rs.enabled && (
        <>
          {r ? (
            <>
              <div className="headline">
                <div>
                  <span className="big">{dec(2).format(r.totalKgToBuy / 1000)}</span>
                  <span className="unit">т арматуры</span>
                </div>
              </div>
              <p className="muted">
                С запасом {rs.reservePct}% · без запаса {int.format(r.totalKg)} кг · проволока ≈ {dec(1).format(r.wireKg)} кг
              </p>

              {r.byDiameter.map((d) => (
                <div key={d.diameter} className="group">
                  <div className="group-head">
                    <strong>Ø{d.diameter}</strong>
                    <span>
                      <b>{int.format(d.stockBars)}</b> прут. по {dec(1).format(rs.stockLength / 1000)} м ·{' '}
                      {int.format(d.kgToBuy)} кг
                    </span>
                  </div>
                </div>
              ))}

              <dl className="stats">
                {r.items.map((it) => (
                  <FragmentItem key={it.name} name={it.name} d={it.diameter} count={it.count} m={it.totalM} kg={it.kg} />
                ))}
              </dl>
              <label className="toggle check-row">
                <input type="checkbox" checked={show3d} onChange={(e) => onShow3d(e.target.checked)} />
                Показать арматуру в 3D
              </label>
            </>
          ) : (
            <p className="muted">Включите плиту — арматура считается для неё.</p>
          )}

          <div className="grid2">
            <NumberField label="Диаметр сеток" value={rs.diameter} onChange={set('diameter')} min={6} max={40} />
            <NumberField label="Шаг" value={rs.step} onChange={set('step')} min={50} max={500} />
            <NumberField label="Сеток (1 или 2)" value={rs.meshes} onChange={set('meshes')} min={1} max={2} suffix="шт" />
            <NumberField label="Защитный слой" value={rs.cover} onChange={set('cover')} min={10} max={100} />
            <NumberField label="Нахлёст" value={rs.lapD} onChange={set('lapD')} min={10} max={80} suffix="d" />
            <NumberField label="Длина прутка" value={rs.stockLength} onChange={set('stockLength')} min={1000} max={12000} />
            <NumberField label="Фиксаторов на м²" value={rs.supportsPerM2} onChange={set('supportsPerM2')} min={0} max={10} step={0.5} suffix="шт" />
            <NumberField label="Запас" value={rs.reservePct} onChange={set('reservePct')} min={0} max={30} suffix="%" />
          </div>
          <label className="toggle check-row">
            <input type="checkbox" checked={rs.uBars} onChange={(e) => onChange({ ...rs, uBars: e.target.checked })} />
            П-образные по торцам плиты
          </label>
          {rs.uBars && (
            <div className="grid2">
              <NumberField label="Диаметр П-образных" value={rs.uDiameter} onChange={set('uDiameter')} min={6} max={40} />
              <NumberField label="Нога (заход в сетку)" value={rs.uLeg} onChange={set('uLeg')} min={100} max={1500} />
            </div>
          )}
          <p className="muted small">
            Типично для плиты под дом из газобетона: две сетки Ø12 (А500С / А-III) шагом 200, защитный слой 40 мм,
            нахлёст 40 диаметров, по торцам — П-образные, верхняя сетка на фиксаторах Ø10.
          </p>
        </>
      )}
    </Panel>
  );
}

function FragmentItem({ name, d, count, m, kg }: { name: string; d: number; count: number; m: number; kg: number }) {
  return (
    <>
      <dt>
        {name} <small>Ø{d}</small>
      </dt>
      <dd>
        {int.format(count)} шт · {int.format(m)} м · {int.format(kg)} кг
      </dd>
    </>
  );
}
