import { Check } from 'lucide-react';

interface TactileToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function TactileToggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: TactileToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-3 w-full text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed group"
    >
      <div className="min-w-0">
        <span className="block text-sm font-medium text-ink-primary">{label}</span>
        {description && (
          <span className="block text-xs text-ink-secondary">{description}</span>
        )}
      </div>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-control border border-border-ink tactile-press-sm ${
          checked ? 'bg-accent' : 'bg-surface-2'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-control bg-surface-1 border border-border-ink transition-transform duration-150 ${
            checked ? 'translate-x-5.5' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}

interface TactileCheckboxProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}

export function TactileCheckbox({
  checked,
  onChange,
  label,
  disabled = false,
}: TactileCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2.5 text-sm text-ink-primary cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <span
        className={`inline-flex h-5 w-5 items-center justify-center rounded-checkbox border border-border-ink tactile-press-sm ${
          checked ? 'bg-accent text-accent-ink' : 'bg-surface-1 text-transparent'
        }`}
      >
        <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
      </span>
      <span className="font-medium">{label}</span>
    </button>
  );
}
