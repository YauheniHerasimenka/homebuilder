import type { WallResult } from '../core/estimate';
import { axisLength } from '../core/geometry';
import type { BlockSize, Wall, WallRole } from '../core/types';
import { ROLE_LABELS } from '../core/wallRoles';
import { BlockSelect } from './BlockSelect';
import { NumberField } from './NumberField';

interface Props {
  wall: Wall;
  result: WallResult | undefined;
  onLength: (len: number) => void;
  onBlock: (b: BlockSize) => void;
  onRole: (r: WallRole | undefined) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function WallPanel({ wall, result, onLength, onBlock, onRole, onDelete, onClose }: Props) {
  return (
    <div className="wall-panel">
      <div className="panel-title">
        <h2>Стена {wall.id}</h2>
        <button type="button" className="icon" onClick={onClose} aria-label="Закрыть">
          ×
        </button>
      </div>
      <label className="field">
        <span className="field-label">Тип стены</span>
        <select
          value={wall.role ?? 'auto'}
          onChange={(e) => onRole(e.target.value === 'auto' ? undefined : (e.target.value as WallRole))}
        >
          <option value="auto">Авто{result ? ` (${ROLE_LABELS[result.autoRole].toLowerCase()})` : ''}</option>
          {(Object.keys(ROLE_LABELS) as WallRole[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </label>
      <NumberField label="Длина по оси" value={Math.round(axisLength(wall))} onChange={onLength} min={100} max={100000} />
      {/* key — чтобы при выборе другой стены сбрасывался режим «свой размер» */}
      <BlockSelect key={wall.id} label="Блок" value={wall.block} onChange={onBlock} />
      {result && (
        <dl className="stats">
          <dt>Длина кладки</dt>
          <dd>
            {result.rowLengths[0] === result.rowLengths[1] ? (
              <>{Math.round(result.rowLengths[0])} мм</>
            ) : (
              <>
                {Math.round(result.rowLengths[0])} / {Math.round(result.rowLengths[1])} мм
                <small> (ряды через один — перевязка)</small>
              </>
            )}
          </dd>
          <dt>Рядов</dt>
          <dd>{result.rows}</dd>
          <dt>Кусков в кладке</dt>
          <dd>{result.pieces}</dd>
        </dl>
      )}
      <button type="button" className="delete-wall" onClick={onDelete}>
        Удалить стену
      </button>
    </div>
  );
}
