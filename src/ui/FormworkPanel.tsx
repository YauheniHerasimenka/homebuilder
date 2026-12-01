import type { FormworkResult, FormworkSettings } from '../core/formwork';
import { NumberField } from './NumberField';
import { Panel } from './Panel';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
const int = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

interface Props {
  settings: FormworkSettings;
  result: FormworkResult | null;
  onChange: (s: FormworkSettings) => void;
}

export function FormworkPanel({ settings: s, result: r, onChange }: Props) {
  const set = (k: keyof FormworkSettings) => (v: number) => onChange({ ...s, [k]: v });
  const summary = s.enabled && r ? `${dec(2).format(r.lumberM3)} м³${s.material === 'sheet' ? ` · ${r.sheets} л.` : ''}` : 'выкл';

  return (
    <Panel
      id="formwork"
      title="Опалубка плиты"
      className="results"
      summary={summary}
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
            <button type="button" className={s.material === 'board' ? 'on' : ''} onClick={() => onChange({ ...s, material: 'board' })}>
              Доска
            </button>
            <button type="button" className={s.material === 'sheet' ? 'on' : ''} onClick={() => onChange({ ...s, material: 'sheet' })}>
              Фанера / ОСП
            </button>
          </div>

          {r ? (
            <>
              <div className="headline">
                <div>
                  <span className="big">{dec(2).format(r.lumberM3)}</span>
                  <span className="unit">м³ пиломатериала</span>
                </div>
              </div>
              <p className="muted">
                Периметр {dec(1).format(r.perimeterM)} м · щит высотой {r.height} мм · {dec(1).format(r.areaM2)} м² · запас{' '}
                {s.reservePct}%
              </p>
              <dl className="stats">
                {s.material === 'board' ? (
                  <>
                    <dt>
                      Доска {s.boardThickness}×{s.boardWidth}×{s.boardLength}
                    </dt>
                    <dd>
                      <b>{int.format(r.boards)}</b> шт · {r.boardRows} ряда · {dec(2).format(r.boardsM3)} м³
                    </dd>
                  </>
                ) : (
                  <>
                    <dt>
                      Лист {s.sheetLength}×{s.sheetWidth}×{s.sheetThickness}
                    </dt>
                    <dd>
                      <b>{int.format(r.sheets)}</b> л. ({r.strips} полос, по {r.stripsPerSheet} из листа)
                    </dd>
                  </>
                )}
                <dt>
                  Колья {s.barSection}×{s.barSection}
                </dt>
                <dd>
                  {int.format(r.stakes)} шт по {r.stakeLength} мм
                </dd>
                <dt>Подкосы</dt>
                <dd>
                  {int.format(r.braces)} шт по {r.braceLength} мм
                </dd>
                <dt>Колышки-упоры подкосов</dt>
                <dd>
                  {int.format(r.pegs)} шт по {r.pegLength} мм
                </dd>
                <dt>Брусок всего</dt>
                <dd>
                  {dec(0).format(r.barM)} м · {dec(2).format(r.barM3)} м³
                </dd>
                <dt>Саморезы / гвозди</dt>
                <dd>≈ {int.format(r.screws)} шт</dd>
              </dl>
            </>
          ) : (
            <p className="muted">Включите плиту — опалубка считается по её контуру.</p>
          )}

          <div className="grid2">
            <NumberField label="Щит выше плиты на" value={s.extraHeight} onChange={set('extraHeight')} min={0} max={300} />
            {s.material === 'board' ? (
              <>
                <NumberField label="Ширина доски" value={s.boardWidth} onChange={set('boardWidth')} min={50} max={300} />
                <NumberField label="Толщина доски" value={s.boardThickness} onChange={set('boardThickness')} min={15} max={60} />
                <NumberField label="Длина доски" value={s.boardLength} onChange={set('boardLength')} min={1000} max={7000} />
              </>
            ) : (
              <>
                <NumberField label="Длина листа" value={s.sheetLength} onChange={set('sheetLength')} min={1000} max={3500} />
                <NumberField label="Ширина листа" value={s.sheetWidth} onChange={set('sheetWidth')} min={500} max={2000} />
                <NumberField label="Толщина листа" value={s.sheetThickness} onChange={set('sheetThickness')} min={6} max={30} />
              </>
            )}
            <NumberField label="Брусок (сечение)" value={s.barSection} onChange={set('barSection')} min={30} max={150} />
            <NumberField label="Шаг кольев" value={s.stakeStep} onChange={set('stakeStep')} min={300} max={2000} />
            <NumberField label="Колья в грунт на" value={s.stakeInGround} onChange={set('stakeInGround')} min={0} max={1500} />
            <NumberField label="Шаг подкосов" value={s.braceStep} onChange={set('braceStep')} min={300} max={3000} />
            <NumberField label="Запас" value={s.reservePct} onChange={set('reservePct')} min={0} max={50} suffix="%" />
          </div>
          <p className="muted small">
            Обычно: щиты из обрезной доски 25×150 (или ламинированной фанеры/ОСП 18 мм) на 50 мм выше плиты, колья из
            бруска 50×50 через 0,6–0,8 м, подкосы через ~1 м. Если плиту делают с утеплением торца (ЭППС), его можно
            использовать как несъёмную опалубку — тогда доски нужны только на подпорки.
          </p>
        </>
      )}
    </Panel>
  );
}
