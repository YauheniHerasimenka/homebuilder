import type { SketchLine, SketchStyle } from '../core/types';
import { NumberField } from './NumberField';

export const SKETCH_STYLES: Record<SketchStyle, string> = {
  dash: 'Пунктир',
  dashdot: 'Штрихпунктир',
  solid: 'Сплошная',
};

interface Props {
  line: SketchLine;
  onChange: (l: SketchLine) => void;
  onDelete: () => void;
  onClose: () => void;
}

/** Меню линии-эскиза: стиль, длина (конец b сдвигается вдоль линии), удаление. */
export function LinePanel({ line, onChange, onDelete, onClose }: Props) {
  const len = Math.hypot(line.b.x - line.a.x, line.b.y - line.a.y);
  const setLength = (v: number) => {
    const k = len > 0 ? v / len : 1;
    onChange({ ...line, b: { x: line.a.x + (line.b.x - line.a.x) * k, y: line.a.y + (line.b.y - line.a.y) * k } });
  };
  return (
    <div className="wall-panel">
      <div className="panel-title">
        <h2>Линия {line.id}</h2>
        <button type="button" className="icon" onClick={onClose} aria-label="Закрыть">
          ×
        </button>
      </div>
      <label className="field">
        <span className="field-label">Вид линии</span>
        <select value={line.style} onChange={(e) => onChange({ ...line, style: e.target.value as SketchStyle })}>
          {(Object.keys(SKETCH_STYLES) as SketchStyle[]).map((s) => (
            <option key={s} value={s}>
              {SKETCH_STYLES[s]}
            </option>
          ))}
        </select>
      </label>
      <NumberField label="Длина" value={Math.round(len)} onChange={setLength} min={10} max={200000} />
      <p className="muted small">Линия только для чертежа — в расчёт материалов не входит.</p>
      <button type="button" className="delete-wall" onClick={onDelete}>
        Удалить линию
      </button>
    </div>
  );
}
