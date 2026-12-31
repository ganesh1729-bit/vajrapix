import { useLanguage } from '../../i18n';
import { useAiStore } from '../../store/useAiStore';
import { ActionButton } from './ActionButton';

export function AiError({ job }: { job?: 'ai-detect' | 'depth' | 'pii' }) {
  const { label, t } = useLanguage();
  const { error, retry, run, busy, local } = useAiStore();
  if (!error || (job && job !== retry?.job)) return null;
  return <div role="alert" className="space-y-2 text-xs [overflow-wrap:anywhere]">
    <p className="text-danger">{retry ? 'Local analysis failed. Check model compatibility and connectivity, then retry.' : label(error)}</p>
    {retry && <>
      <p className="font-mono text-ink-secondary">{error.includes('onnx.labels') ? t('onnx.labels') : error.includes('onnx.invalid') ? t('onnx.invalid') : label(error)}</p>
      <ActionButton size="sm" disabled={!!busy} onClick={() => void run(retry.job, retry.scan, retry.task)}>
        {local && retry.job === 'ai-detect' ? t('Run Locally · Cached') : 'Clear cached model & retry'}
      </ActionButton>
    </>}
  </div>;
}
