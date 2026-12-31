import { AiError } from './AiError';
import { useLanguage } from '../../i18n';
import { useEffect } from 'react';
import { useAiStore, cacheKey, chosen } from '../../store/useAiStore';
import type { AiTaskId } from '../../types/v3';
import { ActionButton } from './ActionButton';
import { modelSize } from './AiModelsDrawer';

export function ModelLabel({ task }: { task: AiTaskId }) {
  const prefs = useAiStore(s => s.modelPreferences);
  const m = chosen(prefs,task);
  return <span className="block text-xs text-ink-secondary [overflow-wrap:anywhere]">
    {m.name} · {m.speedTier === 'fast' && 'Fast · '}{m.license} · {modelSize(m)}
  </span>;
}

export function AiRun({ task, vision, ocr, disabled }: {
  task: 'ai-detect' | 'depth' | 'pii'; vision?: boolean; ocr?: boolean; disabled?: boolean;
}) {
  const { t } = useLanguage();
  const { local, refresh, run, busy, cancel, downloadProgress: progress, modelCacheStatus, modelPreferences } = useAiStore();
  useEffect(() => { void refresh(); }, [refresh]);
  const cached = (id: AiTaskId) => modelCacheStatus[cacheKey(chosen(modelPreferences, id))]?.cached;
  const percent = Math.min(100, Math.max(0, Math.round(progress?.progress || 0)));
  return <div className="space-y-2 text-xs">
    <p>Missing model files download on request. Your image stays local.</p>
    {busy && busy !== 'maintenance' ? <>
      <div role="status" className="font-mono">{progress?.task ?? busy} · {progress?.status === 'ready' ? 'Processing' : progress?.status ?? 'Preparing'} · {percent}%</div>
      <progress aria-label="Model progress" max={100} value={percent} className="w-full accent-accent" />
      <ActionButton size="sm" onClick={cancel}>{t('Cancel')}</ActionButton>
    </> : <ActionButton variant="primary" disabled={disabled || !!busy || (task === 'pii' && !vision && !ocr)}
      onClick={() => void run(task, { vision: !!vision, ocr: !!ocr })}>
      {task === 'pii' ? t('Scan for PII') : (task === 'ai-detect' && local) || cached(task) ? t('Run Locally · Cached') : t('Download & Run Locally')}
    </ActionButton>}
    <AiError job={task} />
  </div>;
}
