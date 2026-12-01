import type { OpeningResult } from '../core/estimate';
import { openingName } from '../core/openings';
import type { Opening, OpeningKind, OpeningPreset } from '../core/types';
import { NumberField } from './NumberField';

interface Props {
  opening: Opening;
  result: OpeningResult | undefined;
  presets: OpeningPreset[];
  floorOffset: number;
  onChange: (op: Opening) => void;
  onAlignRows: () => void;
  onSavePreset: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const matches = (p: OpeningPreset, o: Opening) =>
  p.kind === o.kind && p.width === o.width && p.height === o.height && (o.kind === 'door' || p.sill === o.sill);

export function OpeningPanel({ opening: o, result, presets, floorOffset, onChange, onAlignRows, onSavePreset, onDelete, onClose }: Props) {
  const list = presets.filter((p) => p.kind === o.kind);
  const current = list.find((p) => matches(p, o));
  const set = (patch: Partial<Opening>) => onChange({ ...o, ...patch });

  function setKind(kind: OpeningKind) {
    if (kind === o.kind) return;
    const first = presets.find((p) => p.kind === kind);
    onChange({ ...o, kind, ...(first ? { width: first.width, height: first.height, sill: first.sill } : {}) });
  }

  return (
    <div className="wall-panel">
      <div className="panel-title">
        <h2>{openingName(o)}</h2>
        <button type="button" className="icon" onClick={onClose} aria-label="Закрыть">
          ×
        </button>
      </div>

      <div className="seg full">
        <button type="button" className={o.kind === 'window' ? 'on' : ''} onClick={() => setKind('window')}>
          Окно
        </button>
        <button type="button" className={o.kind === 'door' ? 'on' : ''} onClick={() => setKind('door')}>
          Дверь
        </button>
      </div>

      <label className="field">
        <span className="field-label">Размер</span>
        <select
          value={current?.id ?? ''}
          onChange={(e) => {
            const p = list.find((x) => x.id === e.target.value);
            if (p) set({ width: p.width, height: p.height, sill: p.kind === 'window' ? p.sill : o.sill });
          }}
        >
          <option value="" disabled>
            Свой размер
          </option>
          <optgroup label="Стандартные">
            {list
              .filter((p) => !p.custom)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </optgroup>
          {list.some((p) => p.custom) && (
            <optgroup label="Мои шаблоны">
              {list
                .filter((p) => p.custom)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </optgroup>
          )}
        </select>
      </label>

      <div className="grid2">
        <NumberField label="Ширина" value={o.width} onChange={(v) => set({ width: v })} min={300} max={10000} />
        <NumberField
          label={o.kind === 'window' ? 'Высота' : 'Высота от чист. пола'}
          value={o.height}
          onChange={(v) => set({ height: v })}
          min={300}
          max={10000}
        />
        {o.kind === 'window' && (
          <NumberField label="Низ от чист. пола" value={o.sill} onChange={(v) => set({ sill: v })} min={-5000} max={10000} />
        )}
        <NumberField label="От начала стены" value={o.offset} onChange={(v) => set({ offset: v })} min={0} max={100000} />
      </div>

      {result && (
        <dl className="stats">
          <dt>В кладке (от низа)</dt>
          <dd>
            {Math.round(result.rect.y0)}…{Math.round(result.rect.y1)} мм
          </dd>
          <dt>Перемычка</dt>
          <dd>
            {result.lintel
              ? `${Math.round(result.lintel.x1 - result.lintel.x0)} мм из U-блоков`
              : 'армопояс (проём до верха)'}
          </dd>
        </dl>
      )}
      {floorOffset !== 0 && (
        <p className="muted small">Чистый пол на {floorOffset} мм выше низа кладки (меняется в параметрах).</p>
      )}

      <div className="menu-actions">
        <button type="button" onClick={onAlignRows} title="Низ и верх проёма — по швам рядов, без тонких подрезок">
          Подогнать под ряды
        </button>
        <button type="button" onClick={onSavePreset} disabled={!!current}>
          {current ? 'Размер уже в списке' : 'Сохранить размер в мои шаблоны'}
        </button>
      </div>
      <button type="button" className="delete-wall" onClick={onDelete}>
        Удалить {o.kind === 'window' ? 'окно' : 'дверь'}
      </button>
    </div>
  );
}
