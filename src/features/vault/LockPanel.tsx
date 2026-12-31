import { useLanguage } from '../../i18n';
import { useCallback, useEffect, useState } from 'react';
import { FileCode, FileLock2, Image, Vault } from 'lucide-react';
import { imageEngine, isPrfSupported } from '../../workers/workerClient';
import { CoverPicker } from './CoverPicker';
import { useWorkspaceStore, workspaceGuard } from '../../store/useWorkspaceStore';
import { button, describe, download, field, primary, Secret, terminal } from './common';
import { pdfPasswordError } from '../../utils/pdfPassword';
import { htmlExportError, seal, type Format, type Output } from './seal';

const cards = [
  ['vj', 'Vault', 'Native container', Vault],
  ['vj.png', 'Stealth Polyglot', 'PNG with a cover', Image],
  ['html', 'Self-decrypting', 'Offline browser viewer', FileCode],
  ['pdf', 'Encrypted PDF', 'AES-256 · PDF reader', FileLock2],
] as const;

function Keypair() {
  const [keys, setKeys] = useState<Awaited<ReturnType<typeof imageEngine.generateKeys>>>();
  const [busy, setBusy] = useState(false);
  async function generate() {
    const current = workspaceGuard();
    setBusy(true);
    try { const result = await imageEngine.generateKeys(); if (current()) setKeys(result); }
    catch { if (current()) useWorkspaceStore.getState().setError('X25519 key generation failed. Try a newer browser.'); }
    finally { setBusy(false); }
  }
  return <details className="space-y-2">
    <summary className="cursor-pointer font-semibold">My X25519 Keypair</summary>
    {keys ? <>
      <input readOnly aria-label="My public key" className={field} value={keys.publicKey} onFocus={e => e.target.select()} />
      <p>Share only the public key. Save the private key securely before leaving this tab.</p>
      {(['publicKey','privateKey'] as const).map(k => <button type="button" key={k} className={button}
        onClick={() => download(new File([keys[k]], k + '.txt', { type: 'text/plain' }))}>
        Export {k === 'publicKey' ? 'public' : 'private'} key</button>)}
    </> : <button type="button" className={button} disabled={busy} onClick={generate}>{busy ? 'Generating…' : 'Generate keypair'}</button>}
  </details>;
}

export function LockPanel() {
  const { t } = useLanguage();
  const [format, choose] = useState<Format>('vj');
  const [password, change] = useState('');
  const [preset, select] = useState<'interactive' | 'paranoid'>('interactive');
  const [supported, support] = useState<boolean>();
  const [bio, toggle] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [clean, sanitize] = useState(true);
  const [cover, setCover] = useState<File>();
  const [result, finish] = useState<Output>();
  const { setLoading, setError, isLoading, mimeType } = useWorkspaceStore();
  const validationError = format === 'pdf' && password
    ? pdfPasswordError(password) : htmlExportError(format, clean, mimeType);
  const native = format === 'vj' || format === 'vj.png';
  useEffect(() => { void isPrfSupported().then(support, () => support(false)); }, []);
  const changeCover = useCallback((file?: File) => { setCover(file); finish(undefined); }, []);
  async function lock() {
    if (validationError || (format === 'vj.png' && !cover)) return;
    const current = workspaceGuard();
    setError(null);
    setLoading(true, 'Sealing locally…');
    try {
      const output = await seal(format, password, preset, bio, recipient.trim(), clean, cover);
      if (!current()) return;
      finish(output);
      change('');
    } catch (err) {
      if (current())
        setError(err instanceof Error ? err.message.replace(/passphrase/gi, 'password') : 'Could not seal the image.');
    } finally {
      if (current()) setLoading(false);
    }
  }
  async function share(file: File) {
    try {
      if (!navigator.canShare?.({ files: [file] })) return setError('File sharing unavailable. Download the file to share it.');
      await navigator.share({ files: [file] });
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) setError('Could not share. Download the file instead.');
    }
  }
  return <form onSubmit={e => { e.preventDefault(); void lock(); }} onChange={() => finish(undefined)}>
    <fieldset disabled={isLoading} className="min-w-0 space-y-4">
      <legend className="mb-2 font-semibold">{t('Output format')}</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {cards.map(([id, label, hint, Icon]) => <button key={id} type="button" aria-pressed={format === id}
          onClick={() => { if (format !== id) { choose(id); finish(undefined); setCover(undefined); } }}
          className={button + ' text-left aria-pressed:border-accent aria-pressed:bg-surface-2'}>
          <span className="flex items-center gap-2 font-mono text-xs text-accent"><Icon size={15} />.{id}</span>
          <span className="mt-1 block">{label}</span><span className="block text-xs font-normal text-ink-secondary">{hint}</span>
        </button>)}
      </div>
      {format === 'vj.png' && <CoverPicker change={changeCover} />}
      <Secret label={t('Password')} value={password} change={change} creating />
      {format !== 'pdf' && <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs">Argon2id</span>
        {(['interactive','paranoid'] as const).map(p => <button type="button" key={p} aria-pressed={preset === p}
          className={button + ' capitalize aria-pressed:bg-matrix aria-pressed:text-signal'}
          onClick={() => { select(p); finish(undefined); }}>{p}</button>)}
        <p className="basis-full text-xs text-ink-secondary">Interactive unlocks quickly. Paranoid uses more memory and time for archival files.</p>
      </div>}
      {native && <div className="space-y-2 border-y border-border-subtle py-3 text-xs">
        <p className="text-ink-secondary">Each additional key can open this vault on its own.</p>
        <label className="flex items-center gap-2"><input type="checkbox" checked={bio} disabled={!supported}
          onChange={e => toggle(e.target.checked)} />{t('Biometric / Passkey')} {supported ? '· register when locking' : '· PRF unavailable'}</label>
        <details className="space-y-2" open={recipient ? true : undefined}>
          <summary className="cursor-pointer font-semibold">Recipient public key · X25519</summary>
          <input className={field} placeholder="Raw public key · base64url" value={recipient}
            onChange={e => setRecipient(e.target.value)} />
        </details>
        <Keypair />
      </div>}
      <label className="flex items-center gap-2"><input type="checkbox" checked={clean}
        onChange={e => sanitize(e.target.checked)} />{t('Sanitize pixels before locking')}</label>
      {validationError && <p role="alert" className="text-xs text-danger">{validationError}</p>}
      <button className={primary + ' w-full'} disabled={!password || (format === 'vj.png' && !cover) || !!validationError || isLoading}>{isLoading ? 'Sealing…' : t('Lock image')}</button>
    </fieldset>
    {result && <div className="mt-4 space-y-3" role="status">
      <div className={terminal}>
        <div className="text-signal">{result.header ? '[VJIM]' : '[PDF] AES-256 · password'} SEALED</div>
        {result.header && describe(result.header)}
        <div>Sanitized · {result.sanitized ? 'yes' : 'no'}</div>
        <div>{result.file.name} · {result.file.size.toLocaleString()} bytes</div>
      </div>
      <div className="flex gap-2">
        <button type="button" className={primary} onClick={() => download(result.file)}>{t('Download')}</button>
        <button type="button" className={button} onClick={() => share(result.file)}>{t('Share')}</button>
      </div>
    </div>}
  </form>;
}
