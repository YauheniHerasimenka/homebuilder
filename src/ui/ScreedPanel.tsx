import type { ScreedResult, ScreedSettings } from '../core/screed';
import { NumberField } from './NumberField';
import { Panel } from './Panel';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
const int = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

interface Props {
  settings: ScreedSettings;
  result: ScreedResult | null;
  /** Чистый пол над низом кладки, который получился (для подсказки) */
  floorOffset: number;
  onChange: (s: ScreedSettings) => void;
  seeThrough: boolean;
  onSeeThrough: (v: boolean) => void;
}

export function ScreedPanel({ settings: s, result: r, floorOffset, onChange, seeThrough, onSeeThrough }: Props) {
  const set = (k: keyof ScreedSettings) => (v: number) => onChange({ ...s, [k]: v });
  const check = (k: keyof ScreedSettings, label: string, first = false) => (
    <label className={`toggle check-row${first ? ' first' : ''}`}>
      <input type="checkbox" checked={!!s[k]} onChange={(e) => onChange({ ...s, [k]: e.target.checked })} />
      {label}
    </label>
  );
  const summary = !s.enabled ? 'выкл' : r ? `${dec(2).format(r.volumeToBuyM3)} м³` : '—';

  return (
    <Panel id="screed" title="Пол: утеплитель и стяжка" className="results" summary={summary}>
      {check('enabled', 'Считать стяжку пола', true)}
      {s.enabled && (
        <>
          {!r && <p className="muted">Нет замкнутых комнат — стяжка считается по площади комнат на плане.</p>}
          {r && (
            <>
              <div className="headline">
                <div>
                  <span className="big">{dec(2).format(r.volumeToBuyM3)}</span>
                  <span className="unit">м³ стяжки</span>
                </div>
              </div>
              <p className="muted">
                {dec(1).format(r.areaM2)} м² · {r.rooms} пом. · слой {r.thickness} мм · запас {s.reservePct}%
              </p>
              <dl className="stats">
                <dt>Сухой смеси (ЦПС М300)</dt>
                <dd>
                  <b>{int.format(r.bags)}</b> меш. по {s.bagKg} кг <small>({dec(1).format(r.mixKg / 1000)} т)</small>
                </dd>
                <dt>Фиброволокно</dt>
                <dd>{dec(1).format(r.fiberKg)} кг</dd>
                {s.insulation && (
                  <>
                    <dt>Утеплитель {s.insulationThickness} мм</dt>
                    <dd>
                      <b>{int.format(r.insulationSheets)}</b> л. {s.sheetLength}×{s.sheetWidth} ·{' '}
                      {dec(1).format(r.insulationM2)} м² · {dec(2).format(r.insulationM3)} м³
                    </dd>
                  </>
                )}
                {s.film && (
                  <>
                    <dt>Плёнка 200 мкм</dt>
                    <dd>{dec(1).format(r.filmM2)} м²</dd>
                  </>
                )}
                {s.damper && (
                  <>
                    <dt>Демпферная лента</dt>
                    <dd>
                      {dec(1).format(r.damperM)} м · {r.damperRolls} рул. по {s.damperRollM} м
                    </dd>
                  </>
                )}
                {s.heated && s.mesh && (
                  <>
                    <dt>Сетка под трубы</dt>
                    <dd>
                      {r.meshCards} карт {s.meshLength}×{s.meshWidth}
                    </dd>
                  </>
                )}
                <dt>Пирог пола от плиты</dt>
                <dd>{r.buildUp} мм</dd>
              </dl>
            </>
          )}

          <label className="toggle check-row">
            <input type="checkbox" checked={seeThrough} onChange={(e) => onSeeThrough(e.target.checked)} />
            Прозрачный пол в 3D
          </label>
          {check('heated', 'Под трубы тёплого пола')}
          {s.heated ? (
            <div className="grid2">
              <NumberField label="Ø трубы" value={s.pipeDiameter} onChange={set('pipeDiameter')} min={10} max={32} />
              <NumberField label="Стяжки над трубой" value={s.coverAbovePipe} onChange={set('coverAbovePipe')} min={20} max={150} />
            </div>
          ) : (
            <div className="grid2">
              <NumberField label="Толщина стяжки" value={s.thickness} onChange={set('thickness')} min={20} max={200} />
            </div>
          )}
          <div className="grid2">
            <NumberField label="Смеси на м² / 10 мм" value={s.mixKgPerM2Per10mm} onChange={set('mixKgPerM2Per10mm')} min={10} max={30} suffix="кг" />
            <NumberField label="Мешок" value={s.bagKg} onChange={set('bagKg')} min={5} max={50} suffix="кг" />
            <NumberField label="Фибра на м³" value={s.fiberKgPerM3} onChange={set('fiberKgPerM3')} min={0} max={3} suffix="кг" />
            <NumberField label="Запас" value={s.reservePct} onChange={set('reservePct')} min={0} max={30} suffix="%" />
          </div>

          {check('insulation', 'Утеплитель под стяжкой (ЭППС / ППС)')}
          {s.insulation && (
            <div className="grid2">
              <NumberField label="Толщина" value={s.insulationThickness} onChange={set('insulationThickness')} min={10} max={300} />
              <NumberField label="Запас" value={s.insulationReservePct} onChange={set('insulationReservePct')} min={0} max={30} suffix="%" />
              <NumberField label="Лист, длина" value={s.sheetLength} onChange={set('sheetLength')} min={300} max={3000} />
              <NumberField label="Лист, ширина" value={s.sheetWidth} onChange={set('sheetWidth')} min={300} max={1500} />
            </div>
          )}
          {check('film', 'Плёнка под стяжку')}
          {check('damper', 'Демпферная лента по периметру')}
          {s.heated && check('mesh', 'Сетка под трубы (100×100, Ø3–4)')}

          {check('autoLift', 'Поднимать окна и двери на высоту пола')}
          <p className="muted small">
            {s.autoLift
              ? `Чистый пол на ${floorOffset} мм выше низа кладки (пирог пола минус гидроизоляция и раствор под первым рядом). Окна стоят на чистом полу, под ними сами добавляются блоки. Входные двери (в наружных стенах) — тоже, под порогом кладка; двери во внутренних стенах — до плиты, через проём идёт стяжка.`
              : 'Выключено: высота чистого пола задаётся вручную в «Параметрах кладки».'}
          </p>
          <p className="muted small">
            Обычно: по плите — плёнка, ЭППС 50–100 мм, демпферная лента по стенам, сетка, трубы Ø16 и цементно-песчаная
            стяжка М300 с фиброй; над трубой не меньше 30–45 мм, итого стяжка 60–70 мм. Без тёплого пола — 40–50 мм.
          </p>
        </>
      )}
    </Panel>
  );
}
