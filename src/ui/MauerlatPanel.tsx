import type { MauerlatResult, MauerlatSettings } from '../core/mauerlat';
import { NumberField } from './NumberField';
import { Panel } from './Panel';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });

interface Props {
  settings: MauerlatSettings;
  result: MauerlatResult | null;
  onChange: (s: MauerlatSettings) => void;
  /** Включить инструмент «Мауэрлат» на плане */
  onDraw?: () => void;
}

export function MauerlatPanel(props: Props) {
  const { settings: s, result: r, onChange } = props;
  const set = (k: keyof MauerlatSettings) => (v: number) => onChange({ ...s, [k]: v });
  const check = (k: keyof MauerlatSettings, label: string, first = false) => (
    <label className={`toggle check-row${first ? ' first' : ''}`}>
      <input type="checkbox" checked={!!s[k]} onChange={(e) => onChange({ ...s, [k]: e.target.checked })} />
      {label}
    </label>
  );
  const summary = !s.enabled ? 'выкл' : r ? `${dec(1).format(r.lengthM)} м · ${r.pieces} шт` : '—';

  return (
    <Panel id="mauerlat" title="Кровля: мауэрлат" className="results" summary={summary}>
      {check('enabled', 'Считать мауэрлат', true)}
      {s.enabled && (
        <>
          <div className="seg full">
            <button type="button" className={s.kind === 'beam' ? 'on' : ''} onClick={() => onChange({ ...s, kind: 'beam' })}>
              Брус
            </button>
            <button type="button" className={s.kind === 'boards' ? 'on' : ''} onClick={() => onChange({ ...s, kind: 'boards' })}>
              {s.boards} доски
            </button>
          </div>
          {!r && <p className="muted">Нужен замкнутый контур наружных стен или отрезки, нарисованные вручную.</p>}
          {r && (
            <>
              <div className="headline">
                <div>
                  <span className="big">{r.pieces}</span>
                  <span className="unit">шт · {r.pieceLabel}</span>
                </div>
              </div>
              <p className="muted">
                {dec(1).format(r.lengthM)} м по периметру · сечение {r.width}×{r.height} · {dec(2).format(r.volumeM3)} м³ ·
                запас {s.reservePct}%
              </p>
              <dl className="stats">
                <dt>Шпильки М{s.studD}</dt>
                <dd>
                  <b>{r.studs}</b> шт по {r.studLength} мм ({r.studRods} шп. по {s.studStock / 1000} м)
                </dd>
                <dt>Гайки и шайбы (широкие)</dt>
                <dd>
                  {r.nuts} + {r.washers} шт
                </dd>
                {s.kind === 'boards' && (
                  <>
                    <dt>Сшивка досок (гвозди/саморезы)</dt>
                    <dd>{r.fasteners} шт</dd>
                  </>
                )}
                {s.waterproofing && (
                  <>
                    <dt>Гидроизоляция под мауэрлат</dt>
                    <dd>
                      {dec(1).format(r.wpLengthM)} м · {r.wpRolls} рул.
                    </dd>
                  </>
                )}
                {s.antiseptic && (
                  <>
                    <dt>Антисептик</dt>
                    <dd>{dec(1).format(r.antisepticL)} л</dd>
                  </>
                )}
                <dt>По периметру / вручную</dt>
                <dd>
                  {dec(1).format(r.autoM)} м / {dec(1).format(r.manualM)} м
                </dd>
                <dt>Углов и примыканий</dt>
                <dd>{r.corners}</dd>
              </dl>
            </>
          )}

          {s.kind === 'beam' ? (
            <div className="grid2">
              <NumberField label="Ширина бруса" value={s.beamWidth} onChange={set('beamWidth')} min={50} max={300} />
              <NumberField label="Высота бруса" value={s.beamHeight} onChange={set('beamHeight')} min={50} max={300} />
              <NumberField label="Нахлёст на стыках" value={s.joinLap} onChange={set('joinLap')} min={0} max={1000} />
            </div>
          ) : (
            <div className="grid2">
              <NumberField label="Досок в пакете" value={s.boards} onChange={set('boards')} min={2} max={5} suffix="шт" />
              <NumberField label="Ширина доски" value={s.boardWidth} onChange={set('boardWidth')} min={100} max={300} />
              <NumberField label="Толщина доски" value={s.boardThickness} onChange={set('boardThickness')} min={25} max={75} />
              <NumberField label="Сшивка — шаг" value={s.fastenerStep} onChange={set('fastenerStep')} min={100} max={1000} />
            </div>
          )}
          <div className="grid2">
            <NumberField label="Отступ от наружной грани" value={s.outerOffset} onChange={set('outerOffset')} min={0} max={300} />
            <NumberField label="Длина пиломатериала" value={s.stockLength} onChange={set('stockLength')} min={2000} max={12000} />
            <NumberField label="Ø шпильки" value={s.studD} onChange={set('studD')} min={8} max={20} />
            <NumberField label="Шаг шпилек" value={s.studStep} onChange={set('studStep')} min={300} max={2000} />
            <NumberField label="Заделка в армопояс" value={s.studEmbed} onChange={set('studEmbed')} min={100} max={500} />
            <NumberField label="Запас" value={s.reservePct} onChange={set('reservePct')} min={0} max={30} suffix="%" />
          </div>
          {check('auto', 'Автоматически по наружному периметру')}
          {props.onDraw && (
            <button type="button" className="wide" onClick={props.onDraw}>
              Нарисовать мауэрлат вручную (M)
            </button>
          )}
          {check('waterproofing', 'Гидроизоляция под мауэрлат (рубероид, гидроизол)')}
          {check('antiseptic', 'Антисептик')}
          <p className="muted small">
            Обычно для шатровой крыши: брус 150×150 (или 100×150, 200×200) хвойный, сухой, антисептированный; либо пакет
            из 2–3 досок 50×150, сшитых гвоздями/саморезами через 300 мм в шахматку, стыки досок вразбежку не ближе 1 м.
            Кладут на гидроизоляцию, на 50 мм от наружной грани, крепят шпильками М12 через 1–1,2 м, замоноличенными в
            армопояс на 200 мм; у каждого угла и стыка — шпилька. Углы и стыки бруса — «в полдерева».
          </p>
        </>
      )}
    </Panel>
  );
}
