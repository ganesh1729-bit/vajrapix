import type { ReactNode } from 'react';

interface PanelCardProps {
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PAD_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
} as const;

/**
 * Outer flat editorial card. Separated strictly by a crisp 1px dark-ink border
 * with zero blurry drop shadow or floating glow.
 */
export function PanelCard({
  children,
  className = '',
  padding = 'md',
}: PanelCardProps) {
  return (
    <section
      className={`bg-surface-1 border border-border-ink rounded-panel ${PAD_CLASSES[padding]} ${className}`}
    >
      {children}
    </section>
  );
}

interface DataTableFrameProps {
  children: ReactNode;
  className?: string;
}

/**
 * Inner rounded table/group frame used inside PanelCard for metadata rows,
 * preset selectors, and forensic parameter clusters.
 */
export function DataTableFrame({ children, className = '' }: DataTableFrameProps) {
  return (
    <div
      className={`bg-surface-1 border border-border-ink rounded-table overflow-hidden ${className}`}
    >
      {children}
    </div>
  );
}
