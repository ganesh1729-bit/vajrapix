import { useEffect, useRef, useState } from 'react';
import { workspaceGuard, useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { BatchTaskKind, BatchRunResult } from '../../types/v2';
import type { ExportFormat } from '../../types/image';
import { imageEngine, terminateImageWorker } from '../../workers/workerClient';
import { downloadBlob, formatBytes } from '../../utils/format';
import { TactileInput, TactileSelect } from './TactileInput';
import { ActionButton } from './ActionButton';

const tasks = [
  { value: 'sanitize', label: 'Sanitize' }, { value: 'compress', label: 'Compress' },
  { value: 'convert', label: 'Convert' }, { value: 'lock-vj', label: 'Lock to .vj' },
];

export function BatchDialog({ files, close }: { files: File[]; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [task, choose] = useState<BatchTaskKind>('sanitize');
  const [format, select] = useState<ExportFormat>('image/png');
  const [password, change] = useState('');
  const [running, start] = useState(false);
  const [count, advance] = useState(0);
  const [result, finish] = useState<BatchRunResult>();
  const [error, fail] = useState('');
  const loading = useWorkspaceStore(s => s.isLoading);
  const alive = useRef(false);
  const processing = useRef(false);
  useEffect(() => {
    alive.current = true;
    const el = dialog.current!;
    el.showModal();
    return () => { alive.current = false; el.close(); if (processing.current) terminateImageWorker(); };
  }, []);
  function reset() {
    finish(undefined);
    fail('');
    advance(0);
  }
  async function run() {
    const valid = workspaceGuard();
    const current = () => alive.current && valid();
    reset();
    start(true);
    try {
      const entries = [];
      for (const [i,file] of files.entries()) {
        const bytes = await file.arrayBuffer();
        if (!current()) return;
        entries.push({ id: String(i), filename: file.name, mimeType: file.type, bytes });
      }
      processing.current = true;
      const output = await imageEngine.runBatchPipeline(entries, { task, password, format }, p => {
        if (current()) advance(p.completed);
      });
      if (current()) { advance(output.items.length); finish(output); change(''); }
    } catch (err) {
      if (current()) fail(err instanceof Error ? err.message : 'Try a smaller batch.');
    } finally {
      processing.current = false;
      if (current()) start(false);
    }
  }
  function dismiss() {
    alive.current = false;
    close();
  }
  const saved = result?.items.reduce((n,item) => item.ok ? n + item.originalBytes - item.outputBytes : n, 0) ?? 0;
  return <dialog ref={dialog} aria-label="Batch ZIP" onCancel={dismiss}
    className="m-auto max-h-[90dvh] w-[calc(100%-1rem)] max-w-lg overflow-y-auto break-words space-y-4 rounded-panel border border-border-subtle bg-surface-1 p-5 text-sm text-ink-primary backdrop:bg-matrix/70">
    <div className="flex items-center justify-between">
      <h2 className="text-lg font-bold">Batch ZIP</h2>
      <ActionButton onClick={dismiss}>{running ? 'Cancel batch' : 'Close'}</ActionButton>
    </div>
    <fieldset disabled={running} className="space-y-3" onChange={reset}>
      <TactileSelect label="Batch action" value={task} options={tasks}
        onChange={e => {
          const next = e.target.value as BatchTaskKind;
          choose(next);
          change('');
          select(next === 'compress' ? 'image/webp' : 'image/png');
        }} />
      {task === 'lock-vj' ? <>
        <TactileInput type="password" autoComplete="new-password" label="Shared password" value={password}
          onChange={e => change(e.target.value)} />
        <p>Each image is sanitized to PNG before locking. ZIP filenames are public.</p>
      </> : <>
        <TactileSelect label="Output format" value={format} onChange={e => select(e.target.value as ExportFormat)}
          options={['PNG','JPEG','WebP'].map(label => ({ label, value: 'image/' + label.toLowerCase() }))} />
        {task === 'compress' && <p>{format === 'image/png' ? 'Lossless PNG' : 'Quality 75%'}</p>}
      </>}
      <ActionButton variant="primary" disabled={loading || (task === 'lock-vj' && !password.trim())}
        onClick={run}>{running ? 'Processing…' : 'Run batch'}</ActionButton>
    </fieldset>
    <div className="terminal space-y-2" role="status">
      <p>{count} / {files.length} processed · 0 B uploaded</p>
      <progress className="w-full accent-signal" max={files.length} value={count} />
      {result && <p>{result.succeeded} passed · {result.failed} failed · {formatBytes(Math.abs(saved))}
        {saved < 0 ? ' added' : ' saved'} before ZIP</p>}
    </div>
    <ol className="max-h-44 overflow-auto break-all font-mono text-xs">
      {files.map((file,i) => {
        const item = result?.items[i];
        return <li key={i} className="border-b border-border-subtle py-1">{file.name}
          {item && (item.ok ? ' · Pass → ' + item.outputName : <span className="text-danger"> · Failed · {item.error}</span>)}
        </li>;
      })}
    </ol>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {result?.zipBytes && <ActionButton variant="primary" onClick={() =>
      downloadBlob(new Blob([result.zipBytes!], { type: 'application/zip' }), 'vajrapix.zip')}>Download ZIP</ActionButton>}
  </dialog>;
}
