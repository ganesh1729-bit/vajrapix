import { CustomModels } from './CustomModels';
import { AiError } from './AiError';
import { useLanguage } from '../../i18n';
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { cacheKey, chosen, customModel, useAiStore, validateCustomModelId } from '../../store/useAiStore';
import type { AiTaskId, ModelPreset } from '../../types/v3';
import { ActionButton } from './ActionButton';

const titles = {
  'ai-detect': 'AI Image Detector', depth: 'Depth Map', 'pii-vision': 'Auto-PII Vision', 'pii-ocr': 'Screenshot OCR',
};
export function modelSize(m: ModelPreset) {
  const a = m.approxSizeMb, b = m.wasmSizeMb ?? a;
  return !a ? 'Size unknown' : '~' + (a === b ? a : Math.min(a,b) + '–' + Math.max(a,b)) + ' MB';
}
export function ModelTrigger({ label }: { label?: string }) {
  const { t } = useLanguage();
  return <button type="button" aria-haspopup="dialog" onClick={() => useAiStore.setState({ open: true })}
    className="shrink-0 cursor-pointer rounded-control border border-border-subtle bg-surface-1 px-2 py-1.5 text-xs font-semibold hover:bg-surface-2">{label ?? t('AI Models')}</button>;
}

function Picker({ task }: { task: AiTaskId }) {
  const { t, label: translate } = useLanguage();
  const { models, modelPreferences, modelCacheStatus, choose, busy, clearModelCache } = useAiStore();
  const local = useAiStore(s => s.local);
  const current = chosen(modelPreferences, task);
  const [id, edit] = useState(modelPreferences.customOverrides[task]?.modelId ?? '');
  const valid = validateCustomModelId(id);
  const options = models.filter(m => m.task === task);
  return <fieldset className="space-y-2" disabled={!!busy}>
    <legend className="mb-2 text-base font-bold">{translate(titles[task])}</legend>
    <div className={task === 'ai-detect' ? 'grid gap-2 md:grid-cols-3' : 'grid gap-2'}>
      {options.map(m => {
        const selected = !(task === 'ai-detect' && local) && m.id === current.id;
        const cached = modelCacheStatus[cacheKey(m)]?.cached;
        return <div key={m.id} className={'flex min-w-0 flex-col gap-2 rounded-panel border p-3 ' +
          (selected ? 'border-accent bg-accent-soft' : 'border-border-subtle bg-surface-1')}>
          <label className="block flex-1 cursor-pointer space-y-2">
            <span className="flex items-start gap-2 font-semibold">
              <input type="radio" className="mt-1 accent-accent" checked={selected} name={task} onChange={() => choose(m)} />
              {m.name}
              {m.isDefault && ' · ' + t('Default')}
            </span>
            <span className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-control border px-1.5">{m.license}</span>
              <span className="font-mono">{modelSize(m)}</span>
              {translate(m.focus ?? m.speedTier)}
            </span>
            <span className="block">{m.description}</span>
            <span className="block text-xs"><b>{t('Best for')}</b> · {m.bestFor}</span>
            <span className="block text-xs"><b>{t('Tradeoffs')}</b> · {m.tradeoffs}</span>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>{cached ? t('Cached · Offline') : cached === false ? t('Not cached') : t('Cache status pending')}</span>
            <button type="button" disabled={cached === false} className="cursor-pointer underline disabled:opacity-50"
              onClick={() => void clearModelCache(m)}>{t('Delete Cache')}</button>
          </div>
        </div>;
      })}
    </div>
    {task !== 'pii-ocr' && <details className="rounded-control bg-surface-2 p-3">
      <summary className="cursor-pointer font-semibold">{t('Advanced · Custom Model ID')}</summary>
      <p className="my-2 text-xs">Enter a compatible Transformers.js ONNX repository on Hugging Face, such as onnx-community/model-name. Runs download directly in your browser with zero photo uploads.</p>
      <input aria-label={titles[task] + ' repository'} aria-invalid={!!id && !valid} placeholder="owner/repo"
        className="w-full rounded-control border bg-surface-1 p-2 font-mono" value={id} onChange={e => edit(e.target.value.trim())} />
      {id && !valid && <p role="alert" className="text-danger">Use owner/repo without a URL, spaces or path segments.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <ActionButton size="sm" disabled={!valid} onClick={() => choose(customModel(task,id))}>{t('Use Model')}</ActionButton>
        <ActionButton size="sm" onClick={() => { edit(''); choose(options.find(m => m.isDefault)!); }}>{t('Reset to Default')}</ActionButton>
      </div>
    </details>}
  </fieldset>;
}

export function ModelSettings() {
  const { t } = useLanguage();
  const { aiCapabilities, modelCacheStatus, busy, disposeAll, clearModelCache, error, storageError } = useAiStore();
  const saved = useAiStore(s => s.saved);
  const count = saved.length + new Set(Object.values(modelCacheStatus).filter(m => m.cached || m.hasWeights).map(m => m.modelId)).size;
  return <div className="space-y-5 p-4 text-sm [overflow-wrap:anywhere]">
    <div className="terminal">{!aiCapabilities ? 'Checking hardware…' :
      aiCapabilities.backend === 'webgpu' ? 'WebGPU Ready' : 'WASM CPU Fallback'} · {count} {t('Cached')}</div>
    <CustomModels />
    <div className="flex flex-wrap gap-2">
      <ActionButton size="sm" disabled={!!busy} onClick={() => void disposeAll()}>{t('Free GPU Memory')}</ActionButton>
      <ActionButton size="sm" disabled={!!busy} onClick={() => void clearModelCache()}>{t('Clear All Cached Models')}</ActionButton>
    </div>
    {busy && <p role="status">{busy === 'maintenance' ? 'Updating local storage…' : 'Wait for processing to finish before switching models.'}</p>}
    <AiError />
    {!error && storageError && <p role="alert" className="text-danger">{storageError}</p>}
    {(Object.keys(titles) as AiTaskId[]).map(task => <Picker key={task} task={task} />)}
  </div>;
}

export function AiModelsDrawer() {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const open = useAiStore(s => s.open);
  useEffect(() => {
    if (open) {
      dialog.current?.showModal();
      void useAiStore.getState().refresh();
    }
  }, [open]);
  return <dialog ref={dialog} onClose={() => useAiStore.setState({ open: false })} aria-labelledby="model-title"
    className="fixed inset-y-0 me-0 ms-auto h-dvh max-h-dvh w-full max-w-5xl overflow-y-auto bg-surface-0 text-ink-primary backdrop:bg-matrix/60">
    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border-subtle bg-surface-0 p-4">
      <h2 id="model-title" className="text-lg font-bold">{t('Local AI Models')}</h2>
      <button aria-label="Close AI Models" className="cursor-pointer p-2" onClick={() => dialog.current?.close()}><X size={18} /></button>
    </div>
    {open && <ModelSettings />}
  </dialog>;
}
