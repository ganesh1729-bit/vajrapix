import { useLanguage } from '../../i18n';
import { SharePhoto } from '../../components/common/SharePhoto';
import { useEffect, useRef, useState } from 'react';
import { ActionButton } from '../../components/common/ActionButton';
import { TactileInput } from '../../components/common/TactileInput';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { LsbDecodeResult } from '../../types/watermark';
import { copyTextToClipboard, downloadBlob, stripFileExtension } from '../../utils/format';
import { imageEngine } from '../../workers/workerClient';

// Version, salt, IV and GCM tag in the PVSB encrypted envelope.
const ENVELOPE_BYTES = 1 + 16 + 12 + 16;
const store = useWorkspaceStore.getState;

export function InvisibleLsbTab() {
  const { t } = useLanguage();
  const [decode, setDecode] = useState(false);
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [bits, setBits] = useState<1 | 2>(1);
  const [capacity, setCapacity] = useState<number>();
  const [result, setResult] = useState<LsbDecodeResult>();
  const [output, setOutput] = useState<ArrayBuffer>();
  const [busy, setBusy] = useState(false);
  const [session] = useState(() => store().originalBuffer);
  const [revision] = useState(() => store().revision);
  const mounted = useRef(false);
  const current = () => mounted.current && store().originalBuffer === session &&
    store().revision === revision && store().activeTab === 'watermark';
  const bytes = new TextEncoder().encode(message).length + (password ? ENVELOPE_BYTES : 0);
  const tooLarge = capacity !== undefined && bytes > capacity;

  useEffect(() => {
    mounted.current = true;
    store().setError(null);
    return () => {
      if (current()) {
        store().clearProcessedOutput();
        store().setLoading(false);
      }
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (decode) return;
    let active = true;
    setCapacity(undefined);
    const measure = async () => {
      try {
        const pixels = await store().ensureRawPixels();
        if (!active || !current() || !pixels) return;
        store().setLoading(true, 'Measuring capacity…');
        const info = await imageEngine.getLsbCapacity(pixels, bits);
        if (active && current()) setCapacity(info.maxBytes);
      } catch (error) {
        if (active && current()) store().setError(error instanceof Error ? error.message : 'Cannot measure capacity.');
      } finally {
        if (active && current()) store().setLoading(false);
      }
    };
    void measure();
    return () => { active = false; };
  }, [decode, bits]);

  const run = async () => {
    setBusy(true);
    store().setError(null);
    try {
      const source = await store().ensureRawPixels();
      if (!source || !current()) return;
      store().setLoading(true, decode ? 'Scanning pixels…' : 'Embedding and verifying PNG…');
      if (decode) {
        const pixels = output ? await imageEngine.decodeImageToPixels(output) : source;
        if (!current()) return;
        const decoded = await imageEngine.decodeLsbWatermark(pixels, password);
        if (current()) setResult(decoded);
        return;
      }
      const encoded = await imageEngine.encodeLsbWatermark(source, {
        message, passphrase: password, bitsPerChannel: bits,
      });
      if (!current()) return;
      const png = await imageEngine.encodePixelsToImage(encoded.pixels, 'image/png');
      if (!current()) return;
      const reloaded = await imageEngine.decodeImageToPixels(png);
      if (!current()) return;
      const verified = await imageEngine.decodeLsbWatermark(reloaded, password);
      if (!current()) return;
      if (verified.message !== message || verified.isEncrypted !== Boolean(password) ||
          verified.bitsPerChannel !== bits) {
        throw new Error('PNG verification failed. Nothing was downloaded. Try a different source image.');
      }
      const blob = new Blob([png], { type: 'image/png' });
      setOutput(png);
      store().setProcessedOutput(blob, {
        filename: stripFileExtension(store().name) + '_lsb.png',
        label: 'Verified LSB', mimeType: blob.type, sizeBytes: blob.size,
        width: source.width, height: source.height,
      });
      downloadBlob(blob, `${stripFileExtension(store().name)}_lsb.png`);
    } catch (error) {
      if (current()) store().setError(error instanceof Error ? error.message : 'Cannot process hidden message.');
    } finally {
      if (current()) {
        setBusy(false);
        store().setLoading(false);
      }
    }
  };

  const discard = () => {
    setOutput(undefined);
    setResult(undefined);
    store().clearProcessedOutput();
  };
  const switchMode = (next: boolean) => {
    if (decode === next) return;
    if (!next) discard();
    setDecode(next);
    setPassword('');
    store().setLoading(false);
    store().setError(null);
  };
  const jpeg = !output && session && new Uint8Array(session)[0] === 255 && new Uint8Array(session)[1] === 216;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <ActionButton disabled={busy} variant={!decode ? 'primary' : 'secondary'} aria-pressed={!decode}
          onClick={() => switchMode(false)}>{t('Encode')}</ActionButton>
        <ActionButton disabled={busy} variant={decode ? 'primary' : 'secondary'} aria-pressed={decode}
          onClick={() => switchMode(true)}>{t('Decode')}</ActionButton>
      </div>
      {decode ? (
        <>
          <p className="text-sm">Scan {output ? 'the newly embedded PNG' : 'the original image'} at both bit depths.</p>
          {output && <ActionButton disabled={busy} onClick={discard}>Use original instead</ActionButton>}
          {result?.requiresPassphrase && (
            <TactileInput id="wm-unlock" label={t('Passphrase required')} type="password" autoComplete="off"
              value={password} disabled={busy} onChange={e => setPassword(e.target.value)} />
          )}
          <ActionButton variant="primary" isLoading={busy} onClick={run}
            disabled={!!result?.requiresPassphrase && !password}>
            {result?.requiresPassphrase ? t('Unlock message') : t('Scan for watermark')}
          </ActionButton>
          {result && (
            <div className="terminal" role="status">
              {result.error ? <p className="text-leak">[ERROR] {result.error}</p> :
                result.message !== undefined ? (
                  <>
                    <p className="text-signal">[VERIFIED] {result.bitsPerChannel}-bit · {result.isEncrypted ? 'AES-GCM' : 'Plain text'}</p>
                    <p className="whitespace-pre-wrap mt-2">{result.message}</p>
                  </>
                ) : result.requiresPassphrase ? '[LOCKED] Enter the passphrase above.' :
                  jpeg ? '[JPEG] No payload found. Lossy compression can destroy hidden bits. Try the original PNG.' :
                    '[SCAN] No Vajrapix payload found.'}
            </div>
          )}
          {result?.message !== undefined && <ActionButton onClick={async () => {
            const copied = await copyTextToClipboard(result.message!);
            if (current()) store().showToast(copied ? 'Message copied' : 'Clipboard unavailable', copied ? 'success' : 'danger');
          }}>{t('Copy message')}</ActionButton>}
        </>
      ) : (
        <>
          <label className="grid gap-2 text-sm">
            {t('Hidden message')}
            <textarea className="min-h-24 rounded-control border border-border-ink p-2"
              value={message} disabled={busy} spellCheck={false}
              onChange={e => { discard(); setMessage(e.target.value); }} />
          </label>
          <TactileInput id="wm-password" label={t('Optional AES-256-GCM passphrase')} type="password"
            autoComplete="new-password" value={password} disabled={busy}
            onChange={e => { discard(); setPassword(e.target.value); }} />
          <div className="grid grid-cols-2 gap-2">
            {([1, 2] as const).map(n => (
              <ActionButton key={n} disabled={busy} variant={bits === n ? 'primary' : 'secondary'}
                aria-pressed={bits === n} onClick={() => {
                  if (bits === n) return;
                  discard();
                  setCapacity(undefined);
                  setBits(n);
                }}>{n}-bit</ActionButton>
            ))}
          </div>
          <div className="terminal" role="status">
            <p className={tooLarge ? 'text-leak' : 'text-signal'}>
              [LSB] {bytes} / {capacity ?? '…'} bytes {password && '(includes 45 encryption bytes)'}
            </p>
            <progress aria-label="Payload capacity" className="w-full accent-signal"
              max={capacity || 1} value={bytes} />
            {capacity === 0 ? <p>Too few opaque pixels. Choose a larger, opaque image.</p> :
              tooLarge && <p>Shorten the message or use a larger image.</p>}
            {output && <p>[VERIFIED] Exported PNG decoded successfully.</p>}
          </div>
          <p className="text-sm text-ink-secondary">{t('Keep the lossless PNG. JPEG, resizing and WhatsApp photo compression can destroy the message.')}</p>
          <ActionButton variant="primary" isLoading={busy} disabled={!message || capacity === undefined || tooLarge}
            onClick={run}>{t('Embed & Download PNG')}</ActionButton>
          {output && <SharePhoto requireOutput />}
        </>
      )}
    </div>
  );
}
