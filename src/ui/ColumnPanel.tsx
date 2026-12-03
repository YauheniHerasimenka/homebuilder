import type { ColumnCalc } from '../core/columns';
import type { Column } from '../core/types';
import { NumberField } from './NumberField';

const dec = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });

interface Props {
  column: Column;
  calc: ColumnCalc | undefined;
  defaultHeight: number;
  onChange: (c: Column) => void;
  onDelete: () => void;
  onClose: () => void;
}

/** Меню колонны: сечение, высота, удаление. */
export function ColumnPanel({ column: c, calc, defaultHeight, onChange, onDelete, onClose }: Props) {
  const own = c.height != null;
  return (
    <div className="wall-panel">
      <div className="panel-title">
        <h2>Колонна {c.id}</h2>
        <button type="button" className="icon" onClick={onClose} aria-label="Закрыть">
          ×
        </button>
      </div>
      <div className="grid2">
        <NumberField label="Ширина (→)" value={c.w} onChange={(w) => onChange({ ...c, w })} min={100} max={2000} />
        <NumberField label="Глубина (↓)" value={c.d} onChange={(d) => onChange({ ...c, d })} min={100} max={2000} />
      </div>
      <label className="toggle check-row">
        <input
          type="checkbox"
          checked={!own}
          onChange={(e) => onChange({ ...c, height: e.target.checked ? null : defaultHeight })}
        />
        Высота по умолчанию ({calc && !own ? calc.height : defaultHeight} мм{calc?.wallId == null ? ', до верха армопояса' : ', как у кладки'})
      </label>
      {own && (
        <NumberField label="Высота" value={c.height!} onChange={(h) => onChange({ ...c, height: h })} min={300} max={20000} />
      )}
      {calc && (
        <dl className="stats">
          <dt>Бетон</dt>
          <dd>{dec(3).format(calc.volumeM3)} м³</dd>
          <dt>Опалубка</dt>
          <dd>{dec(2).format(calc.formworkM2)} м²</dd>
          <dt>Хомутов</dt>
          <dd>{calc.stirrups} шт</dd>
          <dt>Где стоит</dt>
          <dd>{calc.wallId != null ? `в стене ${calc.wallId} (блоки вырезаны)` : 'отдельно'}</dd>
        </dl>
      )}
      <button type="button" className="delete-wall" onClick={onDelete}>
        Удалить колонну
      </button>
    </div>
  );
}
