import { Panel } from './Panel';
import { CUSHION_COMPACTION, type FoundationResult, type FoundationSettings } from '../core/foundation';
import { NumberField } from './NumberField';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
const signed = (v: number) => (v > 0 ? `+${v}` : `${v}`);

interface Props {
  settings: FoundationSettings;
  result: FoundationResult | null;
  onChange: (s: FoundationSettings) => void;
  seeThrough: boolean;
  onSeeThrough: (v: boolean) => void;
}

export function FoundationPanel({ settings: fs, result: f, onChange, seeThrough, onSeeThrough }: Props) {
  const set = (k: keyof FoundationSettings) => (v: number) => onChange({ ...fs, [k]: v });

  return (
    <Panel
      id="foundation"
      title="Фундамент · монолитная плита"
      className="results"
      summary={fs.enabled && f ? `${dec(1).format(f.concreteToBuyM3)} м³ бетона` : 'выкл'}
      actions={
        <label className="toggle">
          <input type="checkbox" checked={fs.enabled} onChange={(e) => onChange({ ...fs, enabled: e.target.checked })} />
          считать
        </label>
      }
    >

      {fs.enabled && (
        <>
          {f ? (
            <>
              <div className="headline">
                <div>
                  <span className="big">{dec(2).format(f.concreteToBuyM3)}</span>
                  <span className="unit">м³ бетона</span>
                </div>
              </div>
              <p className="muted">
                С запасом {fs.reservePct}% · без запаса {dec(2).format(f.concreteM3)} м³
              </p>
              <dl className="stats">
                <dt>Площадь плиты</dt>
                <dd>{dec(1).format(f.areaM2)} м²</dd>
                <dt>Верх / низ плиты</dt>
                <dd>
                  {signed(f.top)} / {signed(f.bottom)} мм
                </dd>
                <dt>Опалубка по периметру</dt>
                <dd>
                  {dec(1).format(f.perimeterM)} м × {fs.thickness} мм
                </dd>
                {fs.cushionEnabled && (
                  <>
                    <dt>Подушка песок/щебень</dt>
                    <dd>
                      {dec(1).format(f.cushionM3)} м³
                      <small> (заказ ≈ {dec(1).format(f.cushionToBuyM3)} с уплотн. ×{CUSHION_COMPACTION})</small>
                    </dd>
                  </>
                )}
                <dt>Выемка грунта</dt>
                <dd>{dec(1).format(f.excavationM3)} м³</dd>
              </dl>
              <label className="toggle check-row">
                <input type="checkbox" checked={seeThrough} onChange={(e) => onSeeThrough(e.target.checked)} />
                Прозрачная плита в 3D
              </label>
              {f.warnings.length > 0 && (
                <ul className="warnings">
                  {f.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="muted">Нарисуйте стены — плита построится по их контуру.</p>
          )}

          <div className="grid2">
            <NumberField label="Толщина плиты" value={fs.thickness} onChange={set('thickness')} min={100} max={1000} />
            <NumberField label="Низ ниже земли на" value={fs.depth} onChange={set('depth')} min={-1000} max={3000} />
            <NumberField label="Выступ за стены (0 — по кладке)" value={fs.overhang} onChange={set('overhang')} min={0} max={1000} />
            <NumberField label="Запас бетона" value={fs.reservePct} onChange={set('reservePct')} min={0} max={30} suffix="%" />
          </div>

          <label className="toggle check-row">
            <input
              type="checkbox"
              checked={fs.cushionEnabled}
              onChange={(e) => onChange({ ...fs, cushionEnabled: e.target.checked })}
            />
            Песчано-щебёночная подушка под плитой
          </label>
          {fs.cushionEnabled && (
            <div className="grid2">
              <NumberField label="Толщина подушки" value={fs.cushion} onChange={set('cushion')} min={50} max={1500} />
              <NumberField label="Шире плиты на" value={fs.cushionExtra} onChange={set('cushionExtra')} min={0} max={2000} />
            </div>
          )}
          <p className="muted small">
            Обычно для дома из газобетона в 1–2 этажа: плита 250–300 мм, бетон В20–В25 (М250–М350), две сетки арматуры
            Ø12 шагом 200, подушка из песка и щебня 300–500 мм, верх плиты на 150–300 мм выше земли. Точные цифры даёт
            расчёт по геологии участка.
          </p>
        </>
      )}
    </Panel>
  );
}
