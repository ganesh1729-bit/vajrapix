import { useLanguage } from '../../i18n';
import { Lock, Stamp } from 'lucide-react';
import { useState } from 'react';
import { PanelCard } from '../../components/common/PanelCard';
import { InvisibleLsbTab } from './InvisibleLsbTab';
import { VisibleTab } from './VisibleTab';

type WatermarkTab = 'visible' | 'lsb';

export function WatermarkView() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<WatermarkTab>('visible');

  return (
    <div className="flex flex-col gap-4">
      <PanelCard padding="md" className="flex flex-col gap-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-border-ink bg-surface-2 text-ink-primary">
            <Stamp className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold tracking-tight text-ink-primary">
              {t('Watermark Studio')}
            </h2>
            <p className="text-xs text-ink-secondary">
              {t('Visible overlays & encrypted lossless LSB steganography')}
            </p>
          </div>
        </div>

        {/* 2-Mode Switcher */}
        <div
          className="grid grid-cols-2 gap-1.5"
          role="tablist"
          aria-label="Watermark mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'visible'}
            onClick={() => setTab('visible')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-control border py-2 text-xs font-semibold cursor-pointer ${
              tab === 'visible'
                ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                : 'bg-surface-2 text-ink-secondary border-border-subtle hover:text-ink-primary'
            }`}
          >
            <Stamp className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Visible Mark')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'lsb'}
            onClick={() => setTab('lsb')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-control border py-2 text-xs font-semibold cursor-pointer ${
              tab === 'lsb'
                ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                : 'bg-surface-2 text-ink-secondary border-border-subtle hover:text-ink-primary'
            }`}
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Invisible LSB')}
          </button>
        </div>

        {tab === 'visible' ? <VisibleTab /> : <InvisibleLsbTab />}
      </PanelCard>
    </div>
  );
}
