import { Panel } from './Panel';
import type { ProjectEstimate } from '../core/estimate';

const int = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });

export function Results({
  estimate,
  reservePct,
  roomsArea,
  roomsCount,
}: {
  estimate: ProjectEstimate;
  reservePct: number;
  roomsArea: number;
  roomsCount: number;
}) {
  const t = estimate.totals;
  return (
    <Panel
      id="blocks"
      title="Газобетон и клей"
      className="results"
      summary={estimate.groups.length ? `${dec(2).format(t.toBuyVolumeM3)} м³` : '—'}
    >
      {estimate.groups.length === 0 ? (
        <p className="muted">Нарисуйте стены на плане.</p>
      ) : (
        <>
          <div className="headline">
            <div>
              <span className="big">{dec(2).format(t.toBuyVolumeM3)}</span>
              <span className="unit">м³ к покупке</span>
            </div>
          </div>
          <p className="muted">
            С запасом {reservePct}% · кладка {dec(2).format(t.netVolumeM3)} м³ · клей {dec(0).format(t.glueKg)} кг (
            {t.glueBags} меш.)
          </p>
          {roomsCount > 0 && (
            <p className="muted">
              Площадь комнат (по полу): <b>{dec(1).format(roomsArea)} м²</b> · {roomsCount} пом.
            </p>
          )}
          {t.anchors > 0 && (
            <p className="muted">
              Гибкие связи (анкеры) в примыканиях стен: {int.format(t.anchors)} шт — через ряд
            </p>
          )}
          {(t.windows > 0 || t.doors > 0) && (
            <p className="muted">
              Окон {t.windows}, дверей {t.doors} · проёмы {dec(2).format(t.openingsAreaM2)} м²
            </p>
          )}

          {estimate.groups.map((g) => (
            <div key={g.key} className={`group${g.material === 'u' ? ' u' : ''}`}>
              <div className="group-head">
                <strong>{g.label}</strong>
                <span>
                  <b>{int.format(g.toBuy)}</b> шт · {dec(2).format(g.toBuyVolumeM3)} м³
                </span>
              </div>
              <dl className="stats">
                <dt>Целых в кладке</dt>
                <dd>{int.format(g.whole)}</dd>
                <dt>Доборов</dt>
                <dd>
                  {int.format(g.cutFromNew + g.cutFromOffcut)}
                  <small> (из обрезков {int.format(g.cutFromOffcut)})</small>
                </dd>
                <dt>Блоков на доборы</dt>
                <dd>{int.format(g.stockForCuts)}</dd>
                <dt>Нужно без запаса</dt>
                <dd>{int.format(g.needed)}</dd>
                <dt>Отход на подрезку</dt>
                <dd>{dec(1).format(g.wastePct)}%</dd>
              </dl>
            </div>
          ))}
        </>
      )}

      {estimate.warnings.length > 0 && (
        <ul className="warnings">
          {estimate.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
