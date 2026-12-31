import { useLanguage } from '../../i18n';
import { useState } from 'react';
import { ActionButton } from '../../components/common/ActionButton';
import { PanelCard } from '../../components/common/PanelCard';
import { TactileInput, TactileSelect } from '../../components/common/TactileInput';
import { TactileSlider } from '../../components/common/TactileSlider';
import { useWorkspaceStore, workspaceGuard } from '../../store/useWorkspaceStore';
import type { CompressFormat, CompressResult } from '../../types/v2';
import { downloadBlob, formatBytes, stripFileExtension } from '../../utils/format';
import { imageEngine } from '../../workers/workerClient';

export function CompressPanel() {
  const { t } = useLanguage();
  const { originalBuffer, name, processedBlob, processedMeta, clearProcessedOutput,
    setProcessedOutput, isLoading, setLoading, setError } = useWorkspaceStore();
  const [format, choose] = useState<CompressFormat>('image/webp');
  const [target, toggle] = useState(false);
  const [kb, size] = useState('250');
  const [quality, adjust] = useState(80);
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [result, finish] = useState<CompressResult>();
  function reset() {
    clearProcessedOutput();
    finish(undefined);
    setError(null);
  }
  async function run() {
    if (!originalBuffer) return;
    const current = workspaceGuard();
    reset();
    setLoading(true, 'Compressing locally…');
    try {
      const out = await imageEngine.compressImage(originalBuffer, {
        format, stripMetadata: true, maxWidth: Number(width) || undefined, maxHeight: Number(height) || undefined,
        ...(target ? { mode: 'target-size', targetBytes: Math.round(Number(kb) * 1024) }
          : { mode: 'quality', quality: quality / 100 }),
      });
      if (!current()) return;
      finish(out);
      setProcessedOutput(new Blob([out.bytes], { type: format }), {
        filename: stripFileExtension(name) + '_compressed.' + format.slice(6), label: 'Compressed',
        mimeType: format, width: out.width, height: out.height, sizeBytes: out.compressedBytes, comparable: true,
      });
    } catch (error) {
      if (current()) setError(error instanceof Error ? error.message : 'Try a smaller image.');
    } finally {
      if (current()) setLoading(false);
    }
  }
  return <PanelCard className="space-y-4">
    <form onChange={reset} onSubmit={e => { e.preventDefault(); void run(); }}>
      <fieldset disabled={isLoading} className="space-y-4">
        <TactileSelect label={t('Output format')} value={format}
          options={['WebP','JPEG','AVIF','PNG'].map(label => ({ label, value: 'image/' + label.toLowerCase() }))}
          onChange={e => choose(e.target.value as CompressFormat)} />
        <div className="flex flex-wrap gap-2">
          {['Quality','Target Size (KB)'].map((label,i) => <ActionButton type="button" key={label}
            variant={target === !!i ? 'primary' : 'secondary'}
            onClick={() => { reset(); toggle(!!i); }}>{label}</ActionButton>)}
        </div>
        {target ? <>
          <TactileInput label={t('Target size (KB)')} type="number" required min={1} value={kb}
            onChange={e => size(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {[100,250,500,1024].map(n => <ActionButton key={n} size="sm" type="button"
              onClick={() => { reset(); size(String(n)); }}>{n === 1024 ? '1 MB' : n + ' KB'}</ActionButton>)}
          </div>
        </> : format !== 'image/png' && <TactileSlider label={t('Quality (%)')} min={5} max={100}
          value={quality} onChange={n => { reset(); adjust(n); }} />}
        {format === 'image/png' && <p className="text-sm">PNG is lossless. Reduce dimensions to save space.</p>}
        <div className="grid grid-cols-2 gap-3">
          <TactileInput label={t('Max width (px)')} type="number" min={1} value={width} onChange={e => setWidth(e.target.value)} />
          <TactileInput label={t('Max height (px)')} type="number" min={1} value={height} onChange={e => setHeight(e.target.value)} />
        </div>
        <ActionButton type="submit" variant="primary">{t('Compress image')}</ActionButton>
      </fieldset>
    </form>
    {result && processedBlob && <><div className="terminal" role="status">
      {formatBytes(result.originalBytes)} → {formatBytes(result.compressedBytes)} · {result.savingsPercent}% saved
      {result.hitTarget !== null && <div>{result.hitTarget ? 'Target met' : 'Over target'} · {kb} KB</div>}
      {result.note}
    </div><ActionButton onClick={() => downloadBlob(processedBlob, processedMeta?.filename ?? name)}>
      {t('Download compressed image')}</ActionButton></>}
  </PanelCard>;
}
