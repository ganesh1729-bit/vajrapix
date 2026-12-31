import { useLanguage } from '../../i18n';
import { CompressPanel } from './CompressPanel';
import { DEFAULT_MATTE } from '../../core/sanitizer/presets';
import { useState } from 'react';
import { ArrowRightLeft, Download, Loader2 } from 'lucide-react';
import { ActionButton } from '../../components/common/ActionButton';
import { PanelCard } from '../../components/common/PanelCard';
import { TactileInput, TactileSelect } from '../../components/common/TactileInput';
import { TactileSlider } from '../../components/common/TactileSlider';
import { SharePhoto } from '../../components/common/SharePhoto';
import { useLiveExport } from '../../components/common/useLiveExport';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ConversionOptions } from '../../types/image';
import { downloadBlob, formatBytes } from '../../utils/format';

const formats = [
  { value: 'image/png', label: 'PNG' },
  { value: 'image/jpeg', label: 'JPEG' },
  { value: 'image/webp', label: 'WebP' },
  { value: 'image/x-icon', label: 'ICO' },
] as const;
const sizes = [16, 32, 48, 64, 128, 256].map(size => ({ value: String(size), label: size + ' × ' + size }));


export function ConvertView() {
  const { label: translate } = useLanguage();
  const [compress, toggle] = useState(false);
  const clear = useWorkspaceStore(s => s.clearProcessedOutput);
  const loading = useWorkspaceStore(s => s.isLoading);
  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-2">
      {['Convert', 'Compress'].map((label, i) => <ActionButton disabled={loading} key={label}
        variant={compress === !!i ? 'primary' : 'secondary'} aria-pressed={compress === !!i}
        onClick={() => { if (compress !== !!i) { clear(); toggle(!!i); } }}>{translate(label)}</ActionButton>)}
    </div>
    {compress ? <CompressPanel /> : <Conversion />}
  </div>;
}

function Conversion() {
  const { t } = useLanguage();
  const original = useWorkspaceStore(s => s.mimeType);
  const dimensions = useWorkspaceStore(s => s.dimensions);
  const [options, setOptions] = useState<ConversionOptions>({
    format: original === 'image/png' ? 'image/webp' : 'image/png', quality: 0.92,
  });
  const { filename, output, running } = useLiveExport(options);
  const icon = options.format === 'image/x-icon';
  const update = (patch: Partial<ConversionOptions>) => setOptions(prev => ({ ...prev, ...patch }));

  return (
    <PanelCard className="space-y-4">
      <h1 className="flex items-center gap-2 text-lg font-bold"><ArrowRightLeft size={20} /> {t('Convert')}</h1>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
        {formats.map(({ value, label }) => (
          <ActionButton key={value} variant={options.format === value ? 'primary' : 'secondary'}
            aria-pressed={options.format === value} onClick={() => update({ format: value })}>
            {label}
          </ActionButton>
        ))}
      </div>
      {icon ? (
        <>
          <TactileSelect label="Icon size" options={sizes} value={options.iconSize ?? 256}
            onChange={e => update({ iconSize: Number(e.target.value) })} />
          <p className="text-sm text-ink-secondary">The image fits inside a square with transparent padding.</p>
        </>
      ) : (
        <>
          {options.format !== 'image/png' && (
            <TactileSlider label={t('Quality (%)')} min={5} max={100} value={Math.round((options.quality ?? 0.92) * 100)}
              onChange={quality => update({ quality: quality / 100 })} />
          )}
          <div className="grid grid-cols-2 gap-4">
            {(['maxWidth', 'maxHeight'] as const).map(key => (
              <TactileInput key={key} type="number" min={1} step={1}
                label={key === 'maxWidth' ? t('Max width (px)') : t('Max height (px)')}
                placeholder={String(key === 'maxWidth' ? dimensions?.width : dimensions?.height)}
                value={options.resize?.[key] ?? ''}
                onChange={e => update({ resize: { ...options.resize, [key]: e.target.value ? Number(e.target.value) : undefined } })} />
            ))}
          </div>
          <p className="text-sm text-ink-secondary">Keeps the aspect ratio. Leave both fields blank for original dimensions.</p>
          {options.format === 'image/jpeg' && <label className="flex items-center gap-2 text-sm">
            Background for transparency
            <input type="color" value={options.backgroundColor ?? DEFAULT_MATTE}
              onChange={e => update({ backgroundColor: e.target.value })} />
          </label>}
        </>
      )}
      <div className="terminal" role="status">
        {running ? <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Converting…</span>
          : output ? '[OUTPUT] ' + filename + ' · ' + formatBytes(output.blob.size) : 'Check the settings above.'}
      </div>
      <div className="flex flex-wrap gap-2">
        <ActionButton variant="primary" disabled={!output} icon={<Download size={16} />}
          onClick={() => output && downloadBlob(output.blob, filename)}>{t('Download converted image')}</ActionButton>
        <SharePhoto requireOutput disabled={!output} />
      </div>
    </PanelCard>
  );
}
