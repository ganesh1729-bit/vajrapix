import { useState } from 'react';
import { useLanguage } from '../../i18n';
import { cacheKey, useAiStore } from '../../store/useAiStore';
import type { CustomOptions, ImportSource } from '../../core/ai/customSpec';
import { ActionButton } from './ActionButton';

const field = 'block w-full rounded-control border border-border-subtle bg-surface-1 p-2';
export function CustomModels() {
  const { t } = useLanguage();
  const { saved, local, models, modelCacheStatus, busy, clearModelCache, saveLocal, cancel } = useAiStore();
  const [remote, internet] = useState(false);
  const [source, change] = useState<ImportSource>({});
  const [options, update] = useState<CustomOptions>({ name: '', normalization: 'Auto', output: 'Auto', flip: false });
  const cached = models.filter(m => {
    const status = modelCacheStatus[cacheKey(m)];
    return status?.hasWeights || status?.cached;
  });
  return <section className="space-y-3">
    <details open className="rounded-control border border-border-subtle p-3">
      <summary className="cursor-pointer font-semibold">{t('onnx.title')}</summary>
      <fieldset disabled={!!busy} className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
        <label>{t('onnx.name')}<input className={field} maxLength={80} value={options.name}
          onChange={e => update({ ...options, name: e.target.value })}/></label>
        <label>{t('onnx.source')}<select className={field} value={Number(remote)}
          onChange={e => { internet(!!Number(e.target.value)); change({}); }}>
          <option value="0">{t('onnx.file')}</option><option value="1">HTTPS / Hugging Face</option>
        </select></label>
        {remote ? <>
          <label>HTTPS / Hugging Face<input className={field} placeholder="https://…/model.onnx · owner/repo"
            value={source.url ?? ''} onChange={e => change({ ...source, url: e.target.value.trim() })}/></label>
          <label>Hugging Face · ONNX<input className={field} placeholder="onnx/model.onnx"
            value={source.filename ?? ''} onChange={e => change({ ...source, filename: e.target.value.trim() || undefined })}/></label>
        </> : <label className="sm:col-span-2">.onnx · ≤ 256 MiB<input type="file" accept=".onnx" className={field}
          onChange={e => change({ ...source, model: e.target.files?.[0] })}/></label>}
        <label key={'weights'+remote}>.onnx_data · {t('onnx.optional')}<input type="file" className={field} accept=".onnx_data"
          onChange={e => change({ ...source, weights: e.target.files?.[0] })}/></label>
        <label key={'config'+remote}>config.json · {t('onnx.optional')}<input className={field} type="file" accept=".json"
          onChange={e => change({ ...source, config: e.target.files?.[0] })}/></label>
        <details className="space-y-2 sm:col-span-2">
          <summary className="cursor-pointer font-semibold">{t('onnx.advanced')}</summary>
          <label>{t('onnx.res')}<input type="number" min={1} max={2048} className={field} placeholder={t('onnx.auto')}
            onChange={e => update({ ...options, resolution: e.target.valueAsNumber || undefined })}/></label>
          <label>{t('onnx.norm')}<select className={field} value={options.normalization}
            onChange={e => update({ ...options, normalization: e.target.value as CustomOptions['normalization'] })}>
            <option value="Auto">{t('onnx.auto')} · config.json / ImageNet</option>
            {['ImageNet','CLIP','[0, 1]','[-1, 1]'].map(v => <option key={v}>{v}</option>)}
          </select></label>
          <label>{t('onnx.output')}<select className={field} value={options.output}
            onChange={e => update({ ...options, output: e.target.value as CustomOptions['output'] })}>
            <option value="Auto">{t('onnx.auto')}</option><option>Sigmoid</option><option>Softmax</option>
          </select></label>
          <label><input type="checkbox" checked={options.flip}
            onChange={e => update({ ...options, flip: e.target.checked })}/> {t('onnx.flip')}</label>
        </details>
        <p className="sm:col-span-2">{t('onnx.labels')} {remote && t('onnx.privacy')}</p>
        <ActionButton size="sm" disabled={!source.model && !source.url}
          onClick={() => void saveLocal(source, options)}>{t('onnx.save')}</ActionButton>
      </fieldset>
    </details>
    {busy === 'maintenance' && <ActionButton size="sm" onClick={cancel}>{t('Cancel')}</ActionButton>}
    <h3 className="font-semibold">{t('onnx.cache')}</h3>
    <ul className="divide-y divide-border-subtle text-xs">
      {[...saved,...cached].map(m => <li key={m.id} className="flex flex-wrap items-center gap-2 py-2">
        <span className="flex-1">{m.name} {'bytes' in m && ' · ' + m.spec}</span>
        <span className="font-mono">~{'bytes' in m ? (m.bytes / 1e6).toFixed(1) : modelCacheStatus[cacheKey(m)]?.approxSizeMb || '?'} MB</span>
        {'bytes' in m && <button disabled={!!busy} className="underline aria-pressed:font-bold" aria-pressed={local?.id === m.id}
          onClick={() => useAiStore.setState({ local: m, error: undefined, retry: undefined })}>{t('Use Model')}</button>}
        <button disabled={!!busy} className="underline" onClick={() => void clearModelCache(m)}>{t('Delete Cache')}</button>
      </li>)}
    </ul>
  </section>;
}
