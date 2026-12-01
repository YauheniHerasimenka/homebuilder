import { useEffect, useState } from 'react';

interface Props {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}

/** Числовое поле: значение уходит наружу только когда оно валидно. */
export function NumberField({ label, value, onChange, min = 0, max = 1e6, step = 1, suffix = 'мм' }: Props) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    if (parseFloat(text) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const parsed = parseFloat(text);
  const invalid = !Number.isFinite(parsed) || parsed < min || parsed > max;

  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className={`field-input${invalid ? ' invalid' : ''}`}>
        <input
          type="number"
          inputMode="decimal"
          value={text}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            setText(e.target.value);
            const v = parseFloat(e.target.value);
            if (Number.isFinite(v) && v >= min && v <= max) onChange(v);
          }}
          onBlur={() => setText(String(value))}
        />
        {suffix && <em>{suffix}</em>}
      </span>
    </label>
  );
}
