import { useState } from 'react';
import { CUSTOM_BLOCK_ID, STANDARD_BLOCKS } from '../core/catalog';
import type { BlockSize } from '../core/types';
import { NumberField } from './NumberField';

const sameSize = (a: BlockSize, b: BlockSize) =>
  a.length === b.length && a.height === b.height && a.thickness === b.thickness;

/** Выбор блока из стандартных или свой размер. */
export function BlockSelect({ label, value, onChange }: { label: string; value: BlockSize; onChange: (b: BlockSize) => void }) {
  const match = STANDARD_BLOCKS.find((b) => sameSize(b, value));
  const [forceCustom, setForceCustom] = useState(!match);
  const selected = forceCustom || !match ? CUSTOM_BLOCK_ID : match.id;

  return (
    <div className="block-select">
      <label className="field">
        <span className="field-label">{label}</span>
        <select
          value={selected}
          onChange={(e) => {
            if (e.target.value === CUSTOM_BLOCK_ID) {
              setForceCustom(true);
              return;
            }
            const b = STANDARD_BLOCKS.find((x) => x.id === e.target.value);
            if (b) {
              setForceCustom(false);
              onChange({ length: b.length, height: b.height, thickness: b.thickness });
            }
          }}
        >
          {STANDARD_BLOCKS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
          <option value={CUSTOM_BLOCK_ID}>Свой размер…</option>
        </select>
      </label>
      {selected === CUSTOM_BLOCK_ID && (
        <div className="grid3">
          <NumberField label="Длина" value={value.length} onChange={(v) => onChange({ ...value, length: v })} min={100} max={2000} />
          <NumberField label="Высота" value={value.height} onChange={(v) => onChange({ ...value, height: v })} min={50} max={1000} />
          <NumberField label="Толщина" value={value.thickness} onChange={(v) => onChange({ ...value, thickness: v })} min={50} max={1000} />
        </div>
      )}
    </div>
  );
}
