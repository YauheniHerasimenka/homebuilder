import type { HeatingResult, HeatingSettings } from '../core/heating';
import { NumberField } from './NumberField';
import { Panel } from './Panel';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });

interface Props {
  settings: HeatingSettings;
  result: HeatingResult | null;
  pipeDiameter: number;
  /** Стяжка включена и под трубы */
  available: boolean;
  onChange: (s: HeatingSettings) => void;
  onPlaceCollector: () => void;
  onRemoveCollector: () => void;
  rooms: { id: number; areaM2: number; heated: boolean }[];
  onRoomHeated: (id: number, heated: boolean) => void;
}

export function HeatingPanel(props: Props) {
  const { settings: s, result: r, pipeDiameter, available, onChange, onPlaceCollector, onRemoveCollector } = props;
  const set = (k: keyof HeatingSettings) => (v: number) => onChange({ ...s, [k]: v });
  const check = (k: keyof HeatingSettings, label: string, first = false) => (
    <label className={`toggle check-row${first ? ' first' : ''}`}>
      <input type="checkbox" checked={!!s[k]} onChange={(e) => onChange({ ...s, [k]: e.target.checked })} />
      {label}
    </label>
  );
  const on = s.enabled && available;
  const summary = !on ? 'выкл' : r ? `${dec(0).format(r.totalM)} м · ${r.outputs} пет.` : '—';

  return (
    <Panel id="heating" title="Тёплый пол (трубы)" className="results" summary={summary}>
      {check('enabled', 'Считать трубы тёплого пола', true)}
      {s.enabled && !available && (
        <p className="muted">Включите в панели «Пол» стяжку с галочкой «Под трубы тёплого пола».</p>
      )}
      {on && (
        <>
          {!r && <p className="muted">Нет замкнутых комнат — трубы раскладываются по комнатам на плане.</p>}
          {r && (
            <>
              <div className="headline">
                <div>
                  <span className="big">{dec(0).format(r.totalM)}</span>
                  <span className="unit">м трубы Ø{pipeDiameter}</span>
                </div>
              </div>
              <p className="muted">
                {r.coils} бухт. по {s.coilM} м · петель {r.outputs} · шаг {s.step} мм ·{' '}
                в комнатах {dec(1).format(r.inRoomM / Math.max(r.areaM2, 0.01))} м/м²
              </p>
              <dl className="stats">
                <dt>Коллектор</dt>
                <dd>
                  на <b>{r.outputs}</b> {r.outputs === 1 ? 'выход' : r.outputs < 5 ? 'выхода' : 'выходов'}
                </dd>
                <dt>Евроконусы Ø{pipeDiameter}</dt>
                <dd>{r.euroconus} шт</dd>
                <dt>Крепёж трубы к сетке</dt>
                <dd>{r.clips} шт</dd>
                {r.loops.map((l) => (
                  <Loop key={l.n} n={l.n} room={l.roomId} total={l.totalM} lead={l.leadM} />
                ))}
              </dl>
              {r.warnings.length > 0 && (
                <ul className="warnings">
                  {r.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </>
          )}

          {props.rooms.length > 0 && (
            <div className="room-heat">
              <span className="field-label">Тёплый пол в помещениях</span>
              {props.rooms.map((room) => (
                <label key={room.id} className="toggle check-row">
                  <input
                    type="checkbox"
                    checked={room.heated}
                    onChange={(e) => props.onRoomHeated(room.id, e.target.checked)}
                  />
                  Пом. {room.id} — {dec(1).format(room.areaM2)} м²
                  {!room.heated && <small className="muted"> · без тёплого пола</small>}
                </label>
              ))}
            </div>
          )}

          <div className="collector-row">
            <button type="button" className="wide" onClick={onPlaceCollector}>
              {r?.collectorPlaced ? 'Переставить коллектор' : 'Поставить коллектор на план'}
            </button>
            {r?.collectorPlaced && (
              <button type="button" onClick={onRemoveCollector} title="Убрать коллектор с плана">
                ×
              </button>
            )}
          </div>

          <div className="grid2">
            <NumberField label="Шаг укладки" value={s.step} onChange={set('step')} min={50} max={400} />
            <NumberField label="Отступ от стен" value={s.wallOffset} onChange={set('wallOffset')} min={50} max={500} />
            <NumberField label="Макс. петля" value={s.maxLoopM} onChange={set('maxLoopM')} min={20} max={150} suffix="м" />
            <NumberField label="Бухта" value={s.coilM} onChange={set('coilM')} min={50} max={1000} suffix="м" />
            <NumberField label="Подводка без коллектора" value={s.leadDefault} onChange={set('leadDefault')} min={0} max={30000} />
            <NumberField label="Подъём к коллектору" value={s.riser} onChange={set('riser')} min={0} max={2000} />
            <NumberField label="Запас на петлю" value={s.reserve} onChange={set('reserve')} min={0} max={10000} />
            <NumberField label="Крепёж через" value={s.clipStep} onChange={set('clipStep')} min={100} max={1500} />
          </div>
          {check('leadsViaDoors', 'Подводки через двери (иначе — напрямую сквозь стены)')}
          {check('showPlan', 'Показать трубы на плане')}
          {check('show3d', 'Показать трубы в 3D (пол станет прозрачным)')}
          <p className="muted small">
            Обычно: труба PE-RT / PEX Ø16, шаг 150 мм (в холодных зонах у окон — 100), от стен 100–150 мм, петля до
            80–100 м, каждая петля — целым куском от коллектора и обратно, без соединений в стяжке. Трубы
            рисуются змейкой; на объекте её часто кладут «улиткой» — длина почти та же.
          </p>
        </>
      )}
    </Panel>
  );
}

function Loop({ n, room, total, lead }: { n: number; room: number; total: number; lead: number }) {
  return (
    <>
      <dt>
        Петля {n} <small>(пом. {room})</small>
      </dt>
      <dd>
        {dec(1).format(total)} м <small>(подводка {dec(1).format(lead)} + запас)</small>
      </dd>
    </>
  );
}
