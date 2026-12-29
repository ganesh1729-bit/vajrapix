import { useId } from 'react';
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';

interface TactileInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  leadingIcon?: ReactNode;
  mono?: boolean;
}

export function TactileInput({
  label,
  leadingIcon,
  mono = false,
  className = '',
  id: providedId,
  ...props
}: TactileInputProps) {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label && (
        <label htmlFor={id} className="text-xs font-medium text-ink-secondary pl-1">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leadingIcon && (
          <span className="pointer-events-none absolute left-3.5 text-ink-muted inline-flex">
            {leadingIcon}
          </span>
        )}
        <input
          id={id}
          className={`min-w-0 w-full rounded-control bg-surface-1 border border-border-ink text-sm text-ink-primary placeholder:text-ink-muted py-2 ${
            leadingIcon ? 'pl-9 pr-4' : 'px-4'
          } shadow-tactile focus:outline-2 focus:outline-offset-1 focus:outline-accent ${
            mono ? 'tabular-mono' : ''
          } ${className}`}
          {...props}
        />
      </div>
    </div>
  );
}

interface SelectOption {
  value: string;
  label: string;
}

interface TactileSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: readonly SelectOption[];
}

export function TactileSelect({
  label,
  options,
  className = '',
  id: providedId,
  ...props
}: TactileSelectProps) {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label && (
        <label htmlFor={id} className="text-xs font-medium text-ink-secondary pl-1">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={id}
          className={`w-full appearance-none rounded-control bg-surface-1 border border-border-ink text-sm font-medium text-ink-primary py-2 pl-4 pr-9 shadow-tactile cursor-pointer focus:outline-2 focus:outline-offset-1 focus:outline-accent ${className}`}
          {...props}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-primary"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
