import { useEffect, useState } from 'react';
import { useWorkspaceStore, workspaceGuard } from '../../store/useWorkspaceStore';
import type { PolyglotCoverMode } from '../../types/v2';
import { imageEngine } from '../../workers/workerClient';
import { button, field } from './common';

const modes = [
  ['branded-card', 'Branded Vault Card'], ['blur', 'Blurred Decoy'], ['custom', 'Custom Cover'],
] as const;

export function CoverPicker({ change }: { change: (file?: File) => void }) {
  const source = useWorkspaceStore(s => s.originalBuffer);
  const [mode, select] = useState<PolyglotCoverMode>('branded-card');
  const [custom, choose] = useState<File>();
  const [url, preview] = useState('');
  const [error, fail] = useState('');

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    const current = workspaceGuard();
    change();
    preview('');
    fail('');
    async function prepare() {
      if (!source || (mode === 'custom' && !custom)) return;
      try {
        const bytes = mode === 'branded-card' ? await imageEngine.generateBrandedVaultCoverPng()
          : mode === 'blur' ? await imageEngine.blurCover(source) : await custom!.arrayBuffer();
        if (mode === 'custom') {
          if (bytes.byteLength < 8 || new DataView(bytes).getUint32(0) !== 0x89504e47)
            throw new Error('Choose a valid PNG cover.');
          if (!active || !current()) return;
          const normalized = await imageEngine.compressImage(bytes, { mode: 'quality', quality: 1,
            format: 'image/png', stripMetadata: true });
          if (active && current()) show(normalized.bytes);
        } else if (active && current()) show(bytes);
      } catch (err) {
        if (active && current()) fail(err instanceof Error ? err.message : 'Try another cover.');
      }
    }
    function show(bytes: ArrayBuffer) {
      const file = new File([bytes], 'cover.png', { type: 'image/png' });
      objectUrl = URL.createObjectURL(file);
      preview(objectUrl);
      change(file);
    }
    void prepare();
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [mode, source, custom, change]);

  return <section data-cover="" className="space-y-2 text-xs">
    <h3 className="font-semibold">Public cover</h3>
    <div className="flex flex-wrap gap-2">{modes.map(([id,label]) =>
      <button type="button" key={id} aria-pressed={mode === id}
        className={button + ' aria-pressed:bg-matrix aria-pressed:text-signal'}
        onClick={() => { if (id !== mode) { change(); select(id); } }}>{label}</button>)}</div>
    <p>Branded Vault Card is best for a consistent locked-file thumbnail on Windows, Android and iOS.</p>
    {mode === 'blur' && <p>Colors and shapes may still identify the photo.</p>}
    {mode === 'custom' && <input aria-label="Custom PNG" type="file" accept="image/png" className={field}
      onChange={e => { change(); choose(e.target.files?.[0]); }} />}
    {error ? <p role="alert" className="text-danger">{error}</p> : url
      ? <img className="mx-auto max-h-36 rounded-control" alt="Public vault cover" src={url} />
      : mode !== 'custom' || custom ? 'Preparing cover…' : 'Choose a PNG.'}
  </section>;
}
