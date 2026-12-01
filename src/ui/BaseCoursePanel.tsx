import type { BaseCourseResult, BaseCourseSettings } from '../core/baseCourse';
import { NumberField } from './NumberField';
import { Panel } from './Panel';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
const int = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

interface Props {
  settings: BaseCourseSettings;
  result: BaseCourseResult | null;
  onChange: (s: BaseCourseSettings) => void;
}

export function BaseCoursePanel({ settings: s, result: r, onChange }: Props) {
  const set = (k: keyof BaseCourseSettings) => (v: number) => onChange({ ...s, [k]: v });
  const parts = r ? [s.waterproofing ? `${r.rolls} рул.` : null, s.mortar ? `${r.mortarBags} меш.` : null] : [];
  const summary = parts.filter(Boolean).join(' · ') || 'выкл';

  return (
    <Panel id="baseCourse" title="Гидроизоляция и первый ряд" className="results" summary={summary}>
      {!r && <p className="muted">Нарисуйте стены.</p>}

      <label className="toggle check-row first">
        <input
          type="checkbox"
          checked={s.waterproofing}
          onChange={(e) => onChange({ ...s, waterproofing: e.target.checked })}
        />
        Отсечная гидроизоляция под стенами
      </label>
      {s.waterproofing && (
        <>
          {r && (
            <>
              <div className="headline">
                <div>
                  <span className="big">{r.rolls}</span>
                  <span className="unit">
                    рул. по {dec(0).format(s.rollWidth / 1000)}×{dec(0).format(s.rollLength / 1000)} м
                  </span>
                </div>
              </div>
              <p className="muted">
                {s.layers} слоя · {dec(1).format(r.waterproofAreaM2)} м² с нахлёстами {s.lapPct}%
              </p>
              <dl className="stats">
                {r.strips.map((g) => (
                  <Strip key={g.width} width={g.width} len={g.lengthM} per={g.stripsPerRoll} rolls={g.rolls} />
                ))}
              </dl>
            </>
          )}
          <div className="grid2">
            <NumberField label="Слоёв" value={s.layers} onChange={set('layers')} min={1} max={4} suffix="шт" />
            <NumberField label="Выпуск за стену" value={s.margin} onChange={set('margin')} min={0} max={300} />
            <NumberField label="Нахлёсты" value={s.lapPct} onChange={set('lapPct')} min={0} max={50} suffix="%" />
            <NumberField label="Толщина слоя" value={s.layerThickness} onChange={set('layerThickness')} min={1} max={10} />
            <NumberField label="Ширина рулона" value={s.rollWidth} onChange={set('rollWidth')} min={200} max={2000} />
            <NumberField label="Длина рулона" value={s.rollLength} onChange={set('rollLength')} min={1000} max={30000} />
          </div>
        </>
      )}

      <label className="toggle check-row">
        <input type="checkbox" checked={s.mortar} onChange={(e) => onChange({ ...s, mortar: e.target.checked })} />
        Первый ряд на цементно-песчаный раствор
      </label>
      {s.mortar && (
        <>
          {r && (
            <dl className="stats">
              <dt>Раствор под первый ряд</dt>
              <dd>
                {dec(2).format(r.mortarM3)} м³ · {int.format(r.mortarKg)} кг
              </dd>
              <dt>Сухой смеси (ЦПС)</dt>
              <dd>
                <b>{r.mortarBags}</b> меш. по {s.mortarBagKg} кг
              </dd>
            </dl>
          )}
          <div className="grid2">
            <NumberField label="Толщина постели" value={s.mortarThickness} onChange={set('mortarThickness')} min={5} max={60} />
            <NumberField label="Запас" value={s.mortarReservePct} onChange={set('mortarReservePct')} min={0} max={50} suffix="%" />
            <NumberField label="Сухой смеси на м³" value={s.mortarKgPerM3} onChange={set('mortarKgPerM3')} min={1000} max={2500} suffix="кг" />
            <NumberField label="Мешок" value={s.mortarBagKg} onChange={set('mortarBagKg')} min={5} max={50} suffix="кг" />
          </div>
        </>
      )}

      <p className="muted small">
        Обычно: по фундаменту под всеми стенами — 2 слоя рулонной гидроизоляции (Бикрост, Гидроизол, рубероид) с
        выпуском 30–50 мм за грань стены; первый ряд кладут на цементно-песчаный раствор М100–М150 слоем 10–30 мм и по
        нему выставляют горизонт, дальше — на клей. Клей для первого ряда в расчёте не учитывается.
      </p>
    </Panel>
  );
}

function Strip({ width, len, per, rolls }: { width: number; len: number; per: number; rolls: number }) {
  return (
    <>
      <dt>
        Полоса {width} мм <small>({per} из ширины рулона)</small>
      </dt>
      <dd>
        {dec(1).format(len)} м · {rolls} рул.
      </dd>
    </>
  );
}
