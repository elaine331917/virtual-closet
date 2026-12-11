import { useState } from 'react';
import { presetColors } from './templates';

export const CUSTOM = 'Custom';
export interface ColorValue {
  colorName: string;
  hex: string;
}

/** 12 preset swatches plus a custom color. */
export default function ColorPicker({ label, value, onChange }: { label: React.ReactNode; value: ColorValue; onChange: (v: ColorValue) => void }) {
  const [customHex, setCustomHex] = useState(value.colorName === CUSTOM ? value.hex : '#2a9d8f');
  const customOn = value.colorName === CUSTOM;

  return (
    <section className="field">
      <h2 className="step" id="color-label">
        {label}: <span className="muted-inline">{customOn ? `Custom ${value.hex.toUpperCase()}` : value.colorName}</span>
      </h2>
      <div className="swatches" role="group" aria-labelledby="color-label">
        {presetColors.map((c) => (
          <button
            key={c.name}
            type="button"
            className="swatch"
            aria-label={c.name}
            aria-pressed={value.colorName === c.name}
            style={{ background: c.hex }}
            onClick={() => onChange({ colorName: c.name, hex: c.hex })}
          />
        ))}
        <label className="swatch custom" data-on={customOn} style={customOn ? { background: value.hex } : undefined}>
          <input
            type="color"
            aria-label={customOn ? 'Custom color, selected' : 'Custom color'}
            value={customOn ? value.hex : customHex}
            onInput={(e) => {
              setCustomHex(e.currentTarget.value);
              onChange({ colorName: CUSTOM, hex: e.currentTarget.value });
            }}
            onClick={() => onChange({ colorName: CUSTOM, hex: customOn ? value.hex : customHex })}
          />
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12" /></svg>
        </label>
      </div>
    </section>
  );
}
