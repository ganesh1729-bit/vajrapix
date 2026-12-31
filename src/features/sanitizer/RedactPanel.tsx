import { downloadBlob } from '../../utils/format';
import { useLanguage } from '../../i18n';
import { usePiiReview } from './PiiReview';
import { useState } from 'react';
import { DrawingSurface, type Point } from '../../components/common/DrawingSurface';
import { ActionButton } from '../../components/common/ActionButton';
import { PanelCard } from '../../components/common/PanelCard';
import { TactileSlider } from '../../components/common/TactileSlider';
import { useWorkspaceStore, workspaceGuard } from '../../store/useWorkspaceStore';
import { imageEngine } from '../../workers/workerClient';
import type { RedactionStroke, RedactionTool } from '../../types/v2';

const tools = [
  ['blackout-rect','Blackout Rect'], ['pixelate-rect','Pixelate Rect'],
  ['blackout-brush','Blackout Brush'], ['pixelate-brush','Pixelate Brush'],
] as const;
const fillColor = '000000';

function mask(s: RedactionStroke, i: number) {
  const color = 'fillColor' in s ? 'text-black' : 'text-warning opacity-70';
  return 'rect' in s ? <rect key={i} {...s.rect} className={color} fill="currentColor" />
    : <polyline key={i} points={s.points.map(p => p.x + ',' + p.y).join(' ')}
      className={color} stroke="currentColor" strokeWidth={2 * s.radius}
      strokeLinecap="round" strokeLinejoin="round" fill="none" />;
}

export function RedactPanel() {
  const { t } = useLanguage();
  const { dimensions, originalBuffer, isLoading, setLoading, setError, loadImageBuffer,
    setActiveTab, redaction, previewUrl } = useWorkspaceStore();
  const [tool, choose] = useState<RedactionTool>('blackout-rect');
  const [strokes, update] = useState<RedactionStroke[]>([]);
  const review = usePiiReview(masks => update(prev => [...prev, ...masks]));
  const [radius, resize] = useState(Math.max(5, Math.round((dimensions?.width ?? 800) / 40)));
  const [blockSize, setBlockSize] = useState(Math.max(12, Math.round((dimensions?.width ?? 800) / 48)));

  function stroke(points: Point[]): RedactionStroke {
    const a = points[0]!, b = points[points.length - 1]!;
    const rect = { x: Math.min(a.x,b.x), y: Math.min(a.y,b.y),
      width: Math.abs(a.x-b.x), height: Math.abs(a.y-b.y) };
    switch (tool) {
      case 'blackout-rect': return { tool, fillColor, rect };
      case 'pixelate-rect': return { tool, blockSize, rect };
      case 'blackout-brush': return { tool, fillColor, points, radius };
      case 'pixelate-brush': return { tool, blockSize, points, radius };
    }
  }

  async function apply(vault: boolean) {
    if (!originalBuffer) return;
    const current = workspaceGuard();
    setError(null);
    setLoading(true, vault ? 'Sanitizing…' : 'Replacing pixels…');
    try {
      if (vault) {
        const { result, proof } = await imageEngine.sanitizeImage(originalBuffer, { format: 'image/png', quality: 1 });
        if (!current()) return;
        if (!proof.isVerifiedClean) throw new Error('Clean verification failed. Review the image before locking.');
        const loading = loadImageBuffer(result.buffer, 'clean.png', 'image/png');
        const handoffCurrent = workspaceGuard();
        await loading;
        if (!handoffCurrent()) return;
        const state = useWorkspaceStore.getState();
        if (state.originalBuffer === result.buffer && state.activeTab === 'sanitizer' && state.inspectResult)
          setActiveTab('vault');
      } else {
        const { bytes, report } = await imageEngine.applyRedaction(originalBuffer, strokes);
        if (!current()) return;
        if (!report.redactedPixels) throw new Error('Draw inside the image first.');
        update([]);
        await loadImageBuffer(bytes, 'redacted.png', 'image/png', false, report);
      }
    } catch (err) {
      if (current()) setError(err instanceof Error ? err.message : 'Could not process this image.');
    } finally {
      if (current()) setLoading(false);
    }
  }
  return <PanelCard className="space-y-3 text-sm">
    <h2 className="font-bold">{t('Redact Pixels')}</h2>
    {review.card}
    <p>Draw on the main preview. Amber marks show where blocks will be pixelated. Use blackout for sensitive details.</p>
    <div className="grid grid-cols-2 gap-2">{tools.map(([id,label]) =>
      <ActionButton key={id} size="sm" variant={tool === id ? 'primary' : 'secondary'}
        onClick={() => choose(id)}>{label}</ActionButton>)}</div>
    {tool.endsWith('brush') && <TactileSlider label="Radius (px)" min={1}
      max={Math.max(10, Math.round((dimensions?.width ?? 800) / 5))} value={radius} onChange={resize} />}
    {tool.startsWith('pixelate') && <TactileSlider label="Block size (px)" min={8}
      max={Math.max(64, Math.round((dimensions?.width ?? 800) / 8))} value={blockSize} onChange={setBlockSize} />}
    <DrawingSurface label="Redaction viewport" disabled={isLoading}
      render={path => <>{(path.length ? [...strokes, stroke(path)] : strokes).map(mask)}{review.overlay}</>}
      commit={path => {
        const next = stroke(path);
        if ('rect' in next && (!next.rect.width || !next.rect.height)) return;
        update(prev => [...prev, next]);
      }} />
    <div className="flex gap-2">
      <ActionButton disabled={!strokes.length || isLoading} onClick={() => update(strokes.slice(0,-1))}>Undo</ActionButton>
      <ActionButton disabled={!strokes.length || isLoading} onClick={() => update([])}>Clear strokes</ActionButton>
    </div>
    <p className="text-xs text-ink-secondary">Applying replaces this working copy permanently. Your original file stays on disk.</p>
    <ActionButton variant="primary" disabled={isLoading || !strokes.length} onClick={() => apply(false)}>
      {strokes.some(s => 'blockSize' in s) ? t('Apply Pixelation and Masks') : t('Apply Irreversible Redaction')}</ActionButton>
    {redaction && <div className="terminal" role="status">
      [BAKED] {redaction.appliedCount} strokes · {redaction.redactedPixels} pixels · {redaction.coveragePercent.toFixed(2)}%
      {!redaction.irreversible && <p>Pixelation retains coarse details. Use blackout for sensitive information.</p>}
      {previewUrl && originalBuffer && <button className="block text-signal underline" onClick={() => downloadBlob(new Blob([originalBuffer], { type: 'image/png' }), 'redacted.png')}>{t('Download redacted PNG')}</button>}
    </div>}
    <ActionButton disabled={isLoading || !!strokes.length} onClick={() => apply(true)}>Sanitize &amp; Send to Vault →</ActionButton>
  </PanelCard>;
}
