import { useEffect, useRef } from 'react';

interface Props {
  label: string;
  /** Свой цвет; null/undefined — по умолчанию */
  value: string | null | undefined;
  fallback: string;
  /** Пока двигаешь в палитре — предпросмотр (без записи в историю) */
  onPreview: (v: string) => void;
  /** Палитра закрыта — записать; null — сбросить на цвет по умолчанию */
  onChange: (v: string | null) => void;
}

/** Выбор цвета объекта в 3D: палитра + сброс. */
export function ColorField({ label, value, fallback, onPreview, onChange }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const latest = useRef(onChange);
  latest.current = onChange;

  // «change» у input[type=color] приходит, когда палитру закрыли — тогда и пишем в историю
  useEffect(() => {
    const el = ref.current!;
    const commit = () => latest.current(el.value);
    el.addEventListener('change', commit);
    return () => el.removeEventListener('change', commit);
  }, []);

  return (
    <div className="color-field">
      <span>{label}</span>
      <input ref={ref} type="color" value={value ?? fallback} onInput={(e) => onPreview(e.currentTarget.value)} onChange={() => {}} />
      {value ? (
        <button type="button" className="icon" onClick={() => onChange(null)} title="Вернуть цвет по умолчанию">
          ↺
        </button>
      ) : (
        <span className="color-default">по умолч.</span>
      )}
    </div>
  );
}
