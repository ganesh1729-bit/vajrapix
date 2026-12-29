import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Lock,
  ScanSearch,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ActionButton } from '../../components/common/ActionButton';
import { TactileInput } from '../../components/common/TactileInput';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { LsbCapacityInfo, LsbDecodeResult } from '../../types/watermark';
import {
  copyTextToClipboard,
  downloadBlob,
  formatBytes,
  rawPixelsToPngBlob,
  stripFileExtension,
} from '../../utils/format';
import { imageEngine } from '../../workers/workerClient';

type LsbMode = 'embed' | 'decode';

// AES-256-GCM envelope overhead (1B version + 16B salt + 12B IV + 16B GCM tag)
const CRYPTO_OVERHEAD_BYTES = 45;

export function InvisibleLsbTab() {
  const name = useWorkspaceStore((s) => s.name);
  const originalBuffer = useWorkspaceStore((s) => s.originalBuffer);
  const ensureRawPixels = useWorkspaceStore((s) => s.ensureRawPixels);
  const setProcessedOutput = useWorkspaceStore((s) => s.setProcessedOutput);
  const setLoading = useWorkspaceStore((s) => s.setLoading);
  const setError = useWorkspaceStore((s) => s.setError);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [mode, setMode] = useState<LsbMode>('embed');
  const [message, setMessage] = useState('');
  const [bitsPerChannel, setBitsPerChannel] = useState<1 | 2>(1);
  const [passphrase, setPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [capacity, setCapacity] = useState<LsbCapacityInfo | null>(null);
  const [encodedPngBlob, setEncodedPngBlob] = useState<Blob | null>(null);
  const [embedding, setEmbedding] = useState(false);

  const [decodePass, setDecodePass] = useState('');
  const [showDecodePass, setShowDecodePass] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const [decodeResult, setDecodeResult] = useState<LsbDecodeResult | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);

  // Reset encoded state when active image changes
  useEffect(() => {
    setEncodedPngBlob(null);
    setDecodeResult(null);
    setCapacity(null);
  }, [originalBuffer]);

  // Compute live LSB capacity whenever in embed mode or bit depth changes
  useEffect(() => {
    if (mode !== 'embed' || !originalBuffer) return;
    let active = true;
    (async () => {
      const pixels = await ensureRawPixels();
      if (!pixels || !active) return;
      const cap = await imageEngine.getLsbCapacity(pixels, bitsPerChannel);
      if (active) setCapacity(cap);
    })().catch(() => {
      // Handled by store error state
    });
    return () => {
      active = false;
    };
  }, [mode, bitsPerChannel, originalBuffer, ensureRawPixels]);

  const usedBytes = useMemo(() => {
    const raw = new TextEncoder().encode(message).byteLength;
    if (raw === 0) return 0;
    return passphrase.trim() ? raw + CRYPTO_OVERHEAD_BYTES : raw;
  }, [message, passphrase]);

  const utilizationPct =
    capacity && capacity.maxBytes > 0
      ? Math.min(100, (usedBytes / capacity.maxBytes) * 100)
      : 0;
  const isOverflow = Boolean(capacity && usedBytes > capacity.maxBytes);

  const handleEmbed = async () => {
    if (!message.length || isOverflow) return;
    setEmbedding(true);
    setError(null);
    setLoading(true, 'Embedding LSB watermark…');
    const start = performance.now();

    try {
      const pixels = await ensureRawPixels();
      if (!pixels) return;

      const res = await imageEngine.encodeLsbWatermark(pixels, {
        message,
        bitsPerChannel,
        passphrase: passphrase.trim() || undefined,
      });

      const pngBuf = await imageEngine.encodePixelsToImage(res.pixels, 'image/png');
      const pngBlob = new Blob([pngBuf], { type: 'image/png' });
      const previewBlob = await rawPixelsToPngBlob(res.pixels);
      const durationMs = Number((performance.now() - start).toFixed(1));

      setEncodedPngBlob(pngBlob);
      setProcessedOutput(previewBlob, {
        label: `LSB Encoded · ${res.bitsPerChannel}-bit${res.isEncrypted ? ' AES-256' : ''}`,
        width: res.pixels.width,
        height: res.pixels.height,
        durationMs,
        mimeType: 'image/png',
        sizeBytes: pngBlob.size,
      });

      showToast(
        `Embedded ${res.payloadBytes} B (${res.utilizationPercent}% capacity)`,
        'success'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to embed invisible LSB watermark.'
      );
    } finally {
      setEmbedding(false);
      setLoading(false);
    }
  };

  const handleDownloadPng = () => {
    if (!encodedPngBlob) return;
    const base = stripFileExtension(name) || 'image';
    downloadBlob(encodedPngBlob, `${base}_lsb.png`);
    showToast(`Downloaded ${base}_lsb.png`, 'success');
  };

  const handleScanDecode = async (overridePass?: string) => {
    setDecoding(true);
    setError(null);
    setLoading(true, 'Scanning LSB bit planes…');

    try {
      const pixels = await ensureRawPixels();
      if (!pixels) return;
      const result = await imageEngine.decodeLsbWatermark(
        pixels,
        overridePass ?? (decodePass.trim() || undefined)
      );
      setDecodeResult(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to decode LSB watermark.'
      );
    } finally {
      setDecoding(false);
      setLoading(false);
    }
  };

  const handleCopyDecoded = async () => {
    if (!decodeResult?.message) return;
    if (await copyTextToClipboard(decodeResult.message)) {
      setCopiedMsg(true);
      window.setTimeout(() => setCopiedMsg(false), 1800);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Sub-tabs: Embed / Decode */}
      <div className="grid grid-cols-2 gap-1.5 rounded-control border border-border-ink bg-surface-2 p-1">
        <button
          type="button"
          onClick={() => setMode('embed')}
          className={`rounded-control py-1.5 text-xs font-semibold cursor-pointer ${
            mode === 'embed'
              ? 'bg-accent text-accent-ink border border-border-ink'
              : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          Embed Message
        </button>
        <button
          type="button"
          onClick={() => setMode('decode')}
          className={`rounded-control py-1.5 text-xs font-semibold cursor-pointer ${
            mode === 'decode'
              ? 'bg-accent text-accent-ink border border-border-ink'
              : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          Decode / Verify
        </button>
      </div>

      {mode === 'embed' ? (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="lsb-message"
              className="text-xs font-semibold text-ink-secondary pl-1"
            >
              Secret Message (UTF-8 / Emoji supported)
            </label>
            <textarea
              id="lsb-message"
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Enter hidden recipient ID, memo, or verification tag…"
              className="w-full rounded-table bg-surface-1 border border-border-ink p-3 text-sm text-ink-primary placeholder:text-ink-muted shadow-tactile focus:outline-2 focus:outline-offset-1 focus:outline-accent resize-y"
            />
          </div>

          {/* Live Byte Capacity Meter */}
          <div className="space-y-1.5 rounded-table border border-border-ink bg-surface-2 p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-ink-secondary">Capacity Meter</span>
              <span
                className={`tabular-mono font-semibold ${
                  isOverflow ? 'text-danger' : 'text-ink-primary'
                }`}
              >
                {formatBytes(usedBytes)} /{' '}
                {capacity ? formatBytes(capacity.maxBytes) : '…'}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-control border border-border-ink bg-surface-1">
              <div
                style={{ width: `${utilizationPct}%` }}
                className={`h-full transition-all duration-150 ${
                  isOverflow ? 'bg-danger' : 'bg-accent'
                }`}
              />
            </div>
            {capacity && (
              <p className="tabular-mono text-[10px] text-ink-muted">
                {capacity.opaquePixelCount.toLocaleString()} opaque px ·{' '}
                {capacity.overheadBytes} B framing overhead
                {passphrase.trim() ? ' + 45 B AES-GCM' : ''}
              </p>
            )}
          </div>

          {/* Bit Depth Toggle */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-ink-secondary">Bit Density</span>
            <div className="grid grid-cols-2 gap-1.5">
              {([1, 2] as const).map((bits) => (
                <button
                  key={bits}
                  type="button"
                  onClick={() => setBitsPerChannel(bits)}
                  className={`rounded-control border py-1.5 text-xs font-semibold cursor-pointer ${
                    bitsPerChannel === bits
                      ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                      : 'bg-surface-2 text-ink-primary border-border-subtle hover:bg-surface-1'
                  }`}
                >
                  {bits === 1 ? '1-bit Stealth' : '2-bit High Capacity'}
                </button>
              ))}
            </div>
          </div>

          {/* Optional AES-256-GCM Passphrase */}
          <div className="relative">
            <TactileInput
              id="lsb-pass"
              type={showPass ? 'text' : 'password'}
              label="Optional AES-256-GCM Passphrase"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Leave blank for unencrypted UTF-8"
              leadingIcon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              aria-label={showPass ? 'Hide passphrase' : 'Show passphrase'}
              className="absolute right-3 bottom-2 text-ink-secondary hover:text-ink-primary cursor-pointer"
            >
              {showPass ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Lossless Warning */}
          <div className="flex items-start gap-2 rounded-table border border-warning bg-warning-soft px-3 py-2 text-xs text-ink-primary">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-warning" aria-hidden="true" />
            <span>
              <strong>Lossless PNG required:</strong> Saving as JPEG or sending via
              WhatsApp/Instagram compression will destroy hidden LSB bits.
            </span>
          </div>

          <ActionButton
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={embedding}
            disabled={!message.length || isOverflow}
            onClick={() => void handleEmbed()}
          >
            Embed &amp; Preview
          </ActionButton>

          {encodedPngBlob && (
            <ActionButton
              variant="secondary"
              size="md"
              className="w-full"
              icon={<Download className="h-4 w-4" aria-hidden="true" />}
              onClick={handleDownloadPng}
            >
              Download Lossless PNG ({formatBytes(encodedPngBlob.size)})
            </ActionButton>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          <p className="text-xs text-ink-secondary leading-relaxed">
            Auto-scans both 1-bit and 2-bit LSB planes of the active image and verifies
            its framing CRC32 checksum.
          </p>

          <ActionButton
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={decoding}
            icon={<ScanSearch className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void handleScanDecode()}
          >
            Scan Image for Hidden Payload
          </ActionButton>

          {decodeResult && (
            <div className="space-y-3 rounded-table border border-border-ink bg-surface-1 p-4">
              {decodeResult.found && decodeResult.message !== undefined ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-control border border-accent bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-ink-primary">
                      <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      Verified Intact
                    </span>
                    <span className="tabular-mono text-[11px] text-ink-secondary">
                      {decodeResult.bitsPerChannel}-bit
                      {decodeResult.isEncrypted ? ' · AES-256-GCM' : ' · Plain UTF-8'}
                    </span>
                  </div>

                  <div className="rounded-table border border-border-subtle bg-surface-2 p-3 tabular-mono text-xs text-ink-primary whitespace-pre-wrap break-words">
                    {decodeResult.message}
                  </div>

                  <ActionButton
                    variant="secondary"
                    size="sm"
                    icon={
                      copiedMsg ? (
                        <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )
                    }
                    onClick={() => void handleCopyDecoded()}
                  >
                    {copiedMsg ? 'Copied' : 'Copy Secret Message'}
                  </ActionButton>
                </>
              ) : decodeResult.requiresPassphrase ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
                    <Lock className="h-4 w-4 text-accent" aria-hidden="true" />
                    <span>Encrypted Payload Detected — Passphrase Required</span>
                  </div>
                  {decodeResult.error && (
                    <p className="rounded-table border border-danger bg-danger-soft px-3 py-2 text-xs text-danger">
                      {decodeResult.error}
                    </p>
                  )}
                  <div className="relative">
                    <TactileInput
                      id="lsb-decode-pass"
                      type={showDecodePass ? 'text' : 'password'}
                      value={decodePass}
                      onChange={(e) => setDecodePass(e.target.value)}
                      placeholder="Enter passphrase to decrypt…"
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDecodePass((v) => !v)}
                      aria-label={showDecodePass ? 'Hide passphrase' : 'Show passphrase'}
                      className="absolute right-3 bottom-2 text-ink-secondary hover:text-ink-primary cursor-pointer"
                    >
                      {showDecodePass ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <ActionButton
                    variant="primary"
                    size="sm"
                    isLoading={decoding}
                    disabled={!decodePass.trim()}
                    onClick={() => void handleScanDecode(decodePass.trim())}
                  >
                    Decrypt Payload
                  </ActionButton>
                </div>
              ) : (
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-ink-primary">
                    {decodeResult.error ? 'Integrity Error' : 'No Payload Found'}
                  </p>
                  <p className="text-ink-secondary">
                    {decodeResult.error ??
                      'No Vajrapix LSB header was detected in this image.'}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
