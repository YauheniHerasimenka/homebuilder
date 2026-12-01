import type { RingFormworkResult, RingFormworkSettings } from '../core/formwork';
import { NumberField } from './NumberField';
import { Panel } from './Panel';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
const int = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

interface Props {
  settings: RingFormworkSettings;
  result: RingFormworkResult | null;
  /** Армопояс из U-блоков — опалубка не нужна */
  uBlocks: boolean;
  onSwitchToMonolith: () => void;
  onChange: (s: RingFormworkSettings) => void;
}

export function RingFormworkPanel({ settings: s, result: r, uBlocks, onSwitchToMonolith, onChange }: Props) {
  const set = (k: keyof RingFormworkSettings) => (v: number) => onChange({ ...s, [k]: v });
  const summary = uBlocks
    ? 'не нужна'
    : s.enabled && r
      ? `${dec(2).format(r.lumberM3)} м³${s.material === 'sheet' ? ` · ${r.sheets} л.` : ''}`
      : 'выкл';

  return (
    <Panel
      id="ringFormwork"
      title="Опалубка армопояса"
      className="results"
      summary={summary}
      actions={
        !uBlocks && (
          <label className="toggle">
            <input type="checkbox" checked={s.enabled} onChange={(e) => onChange({ ...s, enabled: e.target.checked })} />
            считать
          </label>
        )
      }
    >
      {uBlocks ? (
        <>
          <p className="muted">
            Армопояс из U-блоков — U-блок сам служит несъёмной опалубкой, доски и стойки не нужны.
          </p>
          <button type="button" className="wide" onClick={onSwitchToMonolith}>
            Переключить армопояс на монолит в опалубке
          </button>
        </>
      ) : (
        s.enabled && (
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
                  Пояс {dec(1).format(r.lengthM)} м · щиты с 2 сторон высотой {r.height} мм · {dec(1).format(r.areaM2)} м² ·
                  запас {s.reservePct}%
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
                    Стойки {s.barSection}×{s.barSection}
                  </dt>
                  <dd>
                    {int.format(r.posts)} шт по {r.postLength} мм
                  </dd>
                  <dt>Стяжки поверху</dt>
                  <dd>
                    {int.format(r.ties)} шт по {r.tieLength} мм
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
              <p className="muted">Нет стен с монолитным армопоясом.</p>
            )}

            <div className="grid2">
              <NumberField label="Заход на кладку" value={s.overlap} onChange={set('overlap')} min={0} max={300} />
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
              <NumberField label="Шаг стоек" value={s.postStep} onChange={set('postStep')} min={300} max={2000} />
              <NumberField label="Шаг стяжек" value={s.tieStep} onChange={set('tieStep')} min={300} max={2000} />
              <NumberField label="Запас" value={s.reservePct} onChange={set('reservePct')} min={0} max={50} suffix="%" />
            </div>
            <p className="muted small">
              Обычно: щиты из доски 25×150 или фанеры/ОСП с обеих сторон стены, заходят на кладку на 50–100 мм и крепятся
              к ней саморезами; стойки из бруска 50×50 через 0,6–0,8 м, поверху — поперечные планки-стяжки, чтобы бетон не
              распёр щиты. Если снаружи пояс утепляют ЭППС, его ставят вместо наружного щита.
            </p>
          </>
        )
      )}
    </Panel>
  );
}
