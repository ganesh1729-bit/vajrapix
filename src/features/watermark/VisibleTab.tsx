import { useLanguage } from '../../i18n';
import { SharePhoto } from '../../components/common/SharePhoto';
import { useEffect, useRef, useState } from 'react';
import { ActionButton } from '../../components/common/ActionButton';
import { TactileInput, TactileSelect } from '../../components/common/TactileInput';
import { TactileSlider } from '../../components/common/TactileSlider';
import { TactileToggle } from '../../components/common/TactileToggle';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ExportFormat, RawPixelBuffer } from '../../types/image';
import type { VisibleWatermarkOpts, VisibleWatermarkPosition } from '../../types/watermark';
import { downloadBlob, extensionForMime, stripFileExtension } from '../../utils/format';
import { useVisiblePreview } from './useVisiblePreview';

const anchors: VisibleWatermarkPosition[] = [
  'top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right',
];
const formats = [
  { value: 'image/png', label: 'PNG' },
  { value: 'image/jpeg', label: 'JPEG' },
  { value: 'image/webp', label: 'WebP' },
];
const fonts = [
  { value: 'sans-serif', label: 'Sans serif' },
  { value: 'serif', label: 'Serif' },
  { value: 'monospace', label: 'Monospace' },
  { value: 'cursive', label: 'Cursive' },
];

// Load SVG as a browser image, never as executable markup. Downsample the
// decoration before sending it to the worker to limit repeated copy costs.
async function readLogo(file: File): Promise<RawPixelBuffer> {
  if (!['image/png', 'image/webp', 'image/svg+xml'].includes(file.type)) {
    throw new Error('Choose a PNG, WebP or SVG logo.');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(file.type === 'image/svg+xml' ? Infinity : 1,
      2048 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Cannot open logo in this browser.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { data, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function VisibleTab() {
  const { t } = useLanguage();
  const name = useWorkspaceStore(s => s.name);
  const [logoMode, setLogoMode] = useState(false);
  const [loadingLogo, setLoadingLogo] = useState(false);
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  const [format, setFormat] = useState<ExportFormat>('image/png');
  const [opts, setOpts] = useState<VisibleWatermarkOpts>(() => ({
    text: 'CONFIDENTIAL', opacity: 0.4, fontSize: 32, fontWeight: 700,
    color: getComputedStyle(document.documentElement).getPropertyValue('--ink-primary').trim(),
    angleDeg: -25, position: 'tiled', tileGapX: 64, tileGapY: 64, margin: 16,
    scale: 0.2, stagger: true, outline: true,
  }));
  const update = (patch: Partial<VisibleWatermarkOpts>) => setOpts(old => ({ ...old, ...patch }));
  const valid = logoMode ? !!opts.logo : !!opts.text.trim();
  const blob = useVisiblePreview(valid ? opts : null, format);
  const tiled = opts.position === 'tiled';

  const selectLogo = async (file: File) => {
    const id = ++request.current;
    setLoadingLogo(true);
    update({ logo: undefined });
    try {
      const logo = await readLogo(file);
      if (id === request.current) update({ logo });
    } catch (error) {
      if (id === request.current) useWorkspaceStore.getState().setError(
        error instanceof Error ? error.message : 'Cannot read this logo.');
    } finally {
      if (id === request.current) setLoadingLogo(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <ActionButton variant={!logoMode ? 'primary' : 'secondary'} aria-pressed={!logoMode}
          onClick={() => {
            request.current++;
            setLoadingLogo(false);
            setLogoMode(false);
            update({ logo: undefined });
          }}>{t('Text')}</ActionButton>
        <ActionButton variant={logoMode ? 'primary' : 'secondary'} aria-pressed={logoMode}
          onClick={() => setLogoMode(true)}>{t('Image / logo')}</ActionButton>
      </div>
      {logoMode ? (
        <>
          <label className="grid gap-2 text-sm">
            {loadingLogo ? 'Reading logo…' : 'Local logo · PNG, SVG or WebP'}
            <input type="file" accept="image/png,image/svg+xml,image/webp"
              className="min-w-0 w-full rounded-control border p-2 file:mr-2 file:font-bold"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) void selectLogo(file);
              }} />
          </label>
          <TactileSlider id="wm-scale" label="Logo width (%)" min={1} max={100}
            value={Math.round(opts.scale! * 100)} onChange={v => update({ scale: v / 100 })} />
        </>
      ) : (
        <>
          <TactileInput id="wm-text" label={t('Watermark text')} value={opts.text} maxLength={512}
            onChange={e => update({ text: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <TactileSelect id="wm-font" label="Local font" options={fonts} value={opts.fontFamily ?? 'sans-serif'}
              onChange={e => update({ fontFamily: e.target.value })} />
            <TactileSelect id="wm-weight" label="Weight" value={opts.fontWeight}
              options={[{ value: '400', label: 'Regular' }, { value: '700', label: 'Bold' }]}
              onChange={e => update({ fontWeight: Number(e.target.value) })} />
          </div>
          <TactileSlider id="wm-size" label="Font size (px)" min={8} max={400}
            value={opts.fontSize} onChange={fontSize => update({ fontSize })} />
          <div className="flex gap-4 items-center">
            <label className="inline-flex shrink-0 gap-2 items-center text-sm">
              Fill <input type="color" className="h-10 w-12 cursor-pointer" value={opts.color}
                onChange={e => update({ color: e.target.value })} />
            </label>
            <TactileToggle label="Contrasting outline" checked={!!opts.outline} onChange={outline => update({ outline })} />
          </div>
        </>
      )}
      <TactileSlider id="wm-opacity" label={t('Opacity (%)')} min={5} max={100}
        value={Math.round(opts.opacity * 100)} onChange={v => update({ opacity: v / 100 })} />
      <TactileSlider id="wm-angle" label={t('Rotation (°)')} min={-180} max={180}
        value={opts.angleDeg} onChange={angleDeg => update({ angleDeg })} />
      <div className="grid grid-cols-2 gap-2 border-t border-border-subtle pt-4">
        <ActionButton variant={tiled ? 'primary' : 'secondary'} aria-pressed={tiled}
          onClick={() => update({ position: 'tiled' })}>{t('Tiled grid')}</ActionButton>
        <ActionButton variant={!tiled ? 'primary' : 'secondary'} aria-pressed={!tiled}
          onClick={() => update({ position: 'center' })}>{t('Single anchor')}</ActionButton>
      </div>
      {tiled ? (
        <>
          <TactileSlider id="wm-gap-x" label="Horizontal gap (px)" min={0} max={800}
            value={opts.tileGapX!} onChange={tileGapX => update({ tileGapX })} />
          <TactileSlider id="wm-gap-y" label="Vertical gap (px)" min={0} max={800}
            value={opts.tileGapY!} onChange={tileGapY => update({ tileGapY })} />
          <TactileToggle label="Stagger alternate rows" checked={!!opts.stagger} onChange={stagger => update({ stagger })} />
        </>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Anchor position">
            {anchors.map(position => (
              <ActionButton size="sm" key={position} className="capitalize" aria-pressed={opts.position === position}
                variant={position === opts.position ? 'primary' : 'secondary'}
                onClick={() => update({ position })}>{position.replace('-', ' ')}</ActionButton>
            ))}
          </div>
          <TactileSlider id="wm-margin" label="Margin (px)" min={0} max={400}
            value={opts.margin!} onChange={margin => update({ margin })} />
          <p className="text-xs text-ink-secondary">Oversized marks scale down to fit inside the margins.</p>
        </>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-end gap-4">
        <TactileSelect id="wm-format" label={t('Format')} options={formats} value={format}
          onChange={e => setFormat(e.target.value as ExportFormat)} />
        <ActionButton variant="primary" disabled={!blob} onClick={() => blob && downloadBlob(blob,
          `${stripFileExtension(name)}_marked.${extensionForMime(format)}`)}>{t('Download watermark')}</ActionButton>
        <div className="col-span-2"><SharePhoto requireOutput disabled={!blob} /></div>
      </div>
    </div>
  );
}
