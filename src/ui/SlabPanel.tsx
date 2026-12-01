import type { SlabArea } from '../core/types';
import { NumberField } from './NumberField';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });

interface Props {
  slab: SlabArea;
  foundationOn: boolean;
  onChange: (s: SlabArea) => void;
  onDelete: () => void;
  onClose: () => void;
}

/** Меню дополнительного участка плиты: размеры от левого верхнего угла. */
export function SlabPanel({ slab, foundationOn, onChange, onDelete, onClose }: Props) {
  const x0 = Math.min(slab.x0, slab.x1);
  const y0 = Math.min(slab.y0, slab.y1);
  const width = Math.abs(slab.x1 - slab.x0);
  const depth = Math.abs(slab.y1 - slab.y0);

  return (
    <div className="wall-panel">
      <div className="panel-title">
        <h2>Участок плиты {slab.id}</h2>
        <button type="button" className="icon" onClick={onClose} aria-label="Закрыть">
          ×
        </button>
      </div>
      <div className="grid2">
        <NumberField
          label="Ширина (→)"
          value={Math.round(width)}
          onChange={(v) => onChange({ ...slab, x0, y0, x1: x0 + v, y1: y0 + depth })}
          min={100}
          max={100000}
        />
        <NumberField
          label="Глубина (↓)"
          value={Math.round(depth)}
          onChange={(v) => onChange({ ...slab, x0, y0, x1: x0 + width, y1: y0 + v })}
          min={100}
          max={100000}
        />
      </div>
      <dl className="stats">
        <dt>Площадь участка</dt>
        <dd>{dec(2).format((width * depth) / 1e6)} м²</dd>
      </dl>
      <p className="muted small">
        Участок сливается с плитой под домом; толщина и уровень — как у основной плиты. Размеры меняются от левого
        верхнего угла.
      </p>
      {!foundationOn && <p className="muted small">Плита выключена в панели «Фундамент» — участок не считается.</p>}
      <button type="button" className="delete-wall" onClick={onDelete}>
        Удалить участок
      </button>
    </div>
  );
}
