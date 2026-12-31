import { useAiStore } from '../../store/useAiStore';
import { ActionButton } from './ActionButton';

export function AiError({ job }: { job?: 'ai-detect' | 'depth' | 'pii' }) {
  const { error, retry, run, busy } = useAiStore();
  if (!error || (job && job !== retry?.job)) return null;
  return <div role="alert" className="space-y-2 text-xs [overflow-wrap:anywhere]">
    <p className="text-danger">{retry ? 'Local analysis failed. Check model compatibility and connectivity, then retry.' : error}</p>
    {retry && <>
      <p className="font-mono text-ink-secondary">{error}</p>
      <ActionButton size="sm" disabled={!!busy} onClick={() => void run(retry.job, retry.scan, retry.task)}>
        Clear cached model &amp; retry
      </ActionButton>
    </>}
  </div>;
}
