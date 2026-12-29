import { useId } from 'react';
import type { InputHTMLAttributes } from 'react';

interface TactileSliderProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  label: string;
  value: number;
  valueLabel?: string;
  onChange: (value: number) => void;
}

export function TactileSlider({
  label,
  value,
  valueLabel,
  onChange,
  id: providedId,
  className = '',
  ...props
}: TactileSliderProps) {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-semibold text-ink-secondary">
          {label}
        </label>
        <span className="tabular-mono text-xs font-semibold text-ink-primary bg-surface-2 border border-border-subtle rounded-control px-2 py-0.5">
          {valueLabel ?? value}
        </span>
      </div>
      <input
        id={id}
        type="range"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="tactile-range w-full"
        {...props}
      />
    </div>
  );
}
