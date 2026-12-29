import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import type { VaultHeader } from '../../types/vault';

export const field = 'min-w-0 w-full rounded-control border border-border-subtle bg-surface-0 px-3 py-2 font-mono text-sm focus:outline-accent';
export const button = 'cursor-pointer rounded-control border border-border-ink bg-surface-1 px-3 py-2 text-sm font-semibold tactile-press-sm hover:bg-surface-2 disabled:opacity-50';
export const primary = 'cursor-pointer rounded-control border border-border-ink bg-accent text-accent-ink px-4 py-2.5 font-semibold tactile-press-sm disabled:opacity-50';
export const terminal = 'rounded-table bg-matrix p-4 font-mono text-xs leading-6 text-value break-words';

export function describe(header: VaultHeader) {
  const slot = header.slots.find(s => s.type === 'passphrase');
  const p = slot?.params;
  return <><div>Slots · {header.slots.map(s => s.type === 'passphrase' ? 'Password' : s.type).join(' / ')}</div>
    {p && <div>Argon2id · {p.memorySize / 1024} MiB · {p.iterations} passes · p={p.parallelism}</div>}</>;
}

export function download(file: File) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

export function Secret({ label, value, change, creating = false }: {
  label: string; value: string; change: (text: string) => void; creating?: boolean;
}) {
  const [show, setShow] = useState(false);
  const toggleLabel = (show ? 'Hide ' : 'Show ') + (label === 'Password' ? 'password' : 'private key');
  const score = Math.min(value.length, new Set(value).size * 3);
  return <div className="space-y-1.5">
    <label className="block font-semibold" htmlFor="vault-secret">{label}</label>
    <div className="flex gap-2">
      <input id="vault-secret" className={field} type={show ? 'text' : 'password'} value={value}
        autoComplete="off" spellCheck={false} onChange={e => change(e.target.value)} />
      <button type="button" className={button + ' shrink-0 whitespace-nowrap'} aria-label={toggleLabel}
        title={toggleLabel} onClick={() => setShow(!show)}>
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
    {creating && <div className="flex items-center gap-2 text-xs text-ink-secondary">
      <meter min={0} max={20} value={score} low={10} high={16} optimum={20} />
      {score < 10 ? 'Use a longer, unique password' : score < 16 ? 'Moderate length' : 'Long password'} · estimate
    </div>}
  </div>;
}
