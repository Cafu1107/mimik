import { WarningCircleIcon, InfoIcon, XIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import type { Quality } from '../engine/types';
import { useT } from '../i18n';

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    />
  );
}

export function Slider({
  value,
  onChange,
  label,
  min = 0,
  max = 1,
  step = 0.01,
  left,
  right,
  format,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  left?: string;
  right?: string;
  format?: (v: number) => string;
}) {
  return (
    <label className="slider">
      <span className="row-between">
        <span className="field-label">{label}</span>
        {format && <span className="mono muted">{format(value)}</span>}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
      {(left || right) && (
        <span className="slider-ends">
          <span>{left}</span>
          <span>{right}</span>
        </span>
      )}
    </label>
  );
}

export function QualityBadge({ q }: { q: Quality }) {
  const t = useT();
  return (
    <span className="badge" data-q={q}>
      {t(`quality.${q}`)}
    </span>
  );
}

export function Notice({
  children,
  tone,
  onClose,
}: {
  children: ReactNode;
  tone?: 'danger' | 'info';
  onClose?: () => void;
}) {
  const t = useT();
  return (
    <div className="notice" data-tone={tone} role={tone === 'danger' ? 'alert' : 'status'}>
      {tone === 'danger' ? <WarningCircleIcon size={18} weight="bold" /> : <InfoIcon size={18} weight="bold" />}
      <div style={{ flex: 1 }}>{children}</div>
      {onClose && (
        <button type="button" className="btn btn-sm btn-ghost icon-btn" aria-label={t('notice.close')} onClick={onClose}>
          <XIcon size={16} />
        </button>
      )}
    </div>
  );
}
