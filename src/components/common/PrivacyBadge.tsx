import { ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import type { RiskLevel } from '../../types/metadata';

interface PrivacyBadgeProps {
  level: RiskLevel;
  label?: string;
  size?: 'sm' | 'md';
}

const BADGE_STYLES: Record<
  RiskLevel,
  { classes: string; defaultLabel: string; Icon: typeof ShieldCheck }
> = {
  safe: {
    classes: 'bg-accent-soft text-ink-primary border-accent',
    defaultLabel: 'Clean',
    Icon: ShieldCheck,
  },
  caution: {
    classes: 'bg-warning-soft text-ink-primary border-warning',
    defaultLabel: 'Caution',
    Icon: ShieldQuestion,
  },
  high: {
    classes: 'bg-danger-soft text-ink-primary border-danger',
    defaultLabel: 'High Leak Risk',
    Icon: ShieldAlert,
  },
};

export function PrivacyBadge({ level, label, size = 'sm' }: PrivacyBadgeProps) {
  const { classes, defaultLabel, Icon } = BADGE_STYLES[level];
  const sizing = size === 'md' ? 'px-3 py-1 text-xs gap-1.5' : 'px-2.5 py-0.5 text-[11px] gap-1';

  return (
    <span
      className={`inline-flex items-center rounded-control border font-semibold whitespace-nowrap ${classes} ${sizing}`}
    >
      <Icon
        className={`shrink-0 ${
          level === 'safe'
            ? 'text-accent'
            : level === 'caution'
              ? 'text-warning'
              : 'text-danger'
        } ${size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3'}`}
        aria-hidden="true"
      />
      <span>{label ?? defaultLabel}</span>
    </span>
  );
}
