import { useState } from 'react';
import { useAiStore } from '../../store/useAiStore';
import { useWorkspaceStore, workspaceGuard } from '../../store/useWorkspaceStore';
import { aiEngine } from '../../workers/aiWorkerClient';
import { AiRun, ModelLabel } from '../../components/common/AiRun';
import { ModelTrigger } from '../../components/common/AiModelsDrawer';
import { ActionButton } from '../../components/common/ActionButton';
import type { RedactionStroke } from '../../types/v2';
import type { PiiDetectionBox } from '../../types/v3';

function caption(box: PiiDetectionBox) {
  return box.redactedPreview + ' (' + Math.round(box.confidence * 100) + '%)';
}

export function usePiiReview(add: (strokes: RedactionStroke[]) => void) {
  const result = useAiStore(s => s.piiScanResult);
  const busy = useAiStore(s => s.busy);
  const loading = useWorkspaceStore(s => s.isLoading);
  const [vision, people] = useState(true);
  const [ocr, text] = useState(false);
  const [pixelate, change] = useState(false);
  const [review, setReview] = useState<{ result: typeof result; skipped: string[] }>();
  const skipped = review?.result === result ? review?.skipped ?? [] : [];
  const boxes = result?.boxes ?? [];
  const selected = boxes.filter(b => !skipped.includes(b.id));
  const disabled = !!busy || loading;
  function toggle(id: string) {
    if (!disabled) setReview({ result, skipped: skipped.includes(id) ?
      skipped.filter(key => key !== id) : [...skipped, id] });
  }
  async function commit() {
    const current = workspaceGuard();
    const { setLoading, setError } = useWorkspaceStore.getState();
    setLoading(true, 'Preparing masks…');
    try {
      const strokes = await aiEngine.piiBoxesToRedactionStrokes(selected, pixelate ? 'pixelate-rect' : 'blackout-rect');
      if (!current() || useAiStore.getState().piiScanResult !== result) return;
      add(strokes);
      useAiStore.setState({ piiScanResult: undefined });
      setReview(undefined);
    } catch {
      if (current()) setError('Could not prepare masks. Retry or draw the boxes manually.');
    } finally {
      if (current()) setLoading(false);
    }
  }
  const overlay = boxes.map(b => {
    const checked = !skipped.includes(b.id);
    return <rect key={b.id} x={b.x} y={b.y} width={b.width} height={b.height}
      className={checked ? 'cursor-pointer fill-accent/25 stroke-accent' : 'cursor-pointer fill-transparent stroke-warning'}
      vectorEffect="non-scaling-stroke" strokeWidth={3} strokeDasharray={checked ? undefined : '6 4'}
      onPointerDown={e => e.stopPropagation()} onClick={() => toggle(b.id)}>
      <title>{caption(b)}</title></rect>;
  });
  const card = <section className="space-y-3 rounded-panel border border-border-subtle bg-surface-2 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Auto-Detect PII (Local AI)</h3><ModelTrigger />
    </div>
    <label className="flex items-start gap-2"><input className="mt-1 accent-accent" type="checkbox"
      checked={vision} disabled={disabled} onChange={e => people(e.target.checked)} />
      <span>People / Faces<ModelLabel task="pii-vision" /></span></label>
    <label className="flex items-start gap-2"><input className="mt-1 accent-accent" type="checkbox"
      checked={ocr} disabled={disabled} onChange={e => text(e.target.checked)} />
      <span>Screenshot Text (Phones, Emails, URLs, IPs)<ModelLabel task="pii-ocr" /></span></label>
    <p className="text-xs">YOLOS finds people. Check individual faces and missed text manually.</p>
    <AiRun task="pii" vision={vision} ocr={ocr} disabled={loading} />
    {result && <>
      <p className="font-mono text-xs" role="status">{boxes.length} suggestions · {Math.round(result.durationMs)} ms</p>
      {!!boxes.length && <>
        <p>Tap boxes on the photo or check the list. Dashed boxes are excluded.</p>
        <div className="max-h-48 overflow-y-auto rounded-control bg-surface-1 p-2">
          {boxes.map((b,i) => <label key={b.id} className="flex items-center gap-2 py-1.5 font-mono text-xs [overflow-wrap:anywhere]">
            <input type="checkbox" disabled={disabled} checked={!skipped.includes(b.id)} onChange={() => toggle(b.id)} />
            {i+1} · {caption(b)}</label>)}
        </div>
        <div className="flex gap-4">{['Blackout','Pixelate'].map((label,i) => <label key={label}>
          <input type="radio" name="pii-mask" checked={pixelate === !!i} onChange={() => change(!!i)} /> {label}</label>)}</div>
        {pixelate && <p className="text-xs">Pixelation can preserve recognizable detail. Blackout is safer.</p>}
        <ActionButton size="sm" disabled={disabled || !selected.length} onClick={commit}>Add Selected to Redaction ({selected.length})</ActionButton>
      </>}
    </>}
  </section>;
  return { card, overlay };
}
