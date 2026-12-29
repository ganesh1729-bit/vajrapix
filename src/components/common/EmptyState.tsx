import {
  ClipboardPaste,
  Eraser,
  FlaskConical,
  ImageUp,
  ScanEye,
  SearchCode,
  Stamp,
} from 'lucide-react';
import { useState } from 'react';
import { useWorkspaceStore, type WorkspaceTab } from '../../store/useWorkspaceStore';
import { generateSampleLeakyPng } from '../../utils/sampleImage';
import { ActionButton } from './ActionButton';
import { Dropzone } from './Dropzone';
import { DataTableFrame, PanelCard } from './PanelCard';

const TOOL_HIGHLIGHTS: ReadonlyArray<{
  tab: WorkspaceTab;
  title: string;
  desc: string;
  keyHint: string;
  Icon: typeof ScanEye;
}> = [
  {
    tab: 'inspector',
    title: 'Inspector',
    desc: 'EXIF, GPS, binary chunks & hidden preview thumbnails.',
    keyHint: '1',
    Icon: SearchCode,
  },
  {
    tab: 'sanitizer',
    title: 'Sanitizer',
    desc: 'Pixel re-encode eraser with independent clean proof.',
    keyHint: '2',
    Icon: Eraser,
  },
  {
    tab: 'forensics',
    title: 'Forensics',
    desc: 'Bit-planes, levels stretch, CLAHE & 2D FFT spectrum.',
    keyHint: '3',
    Icon: ScanEye,
  },
  {
    tab: 'watermark',
    title: 'Watermark',
    desc: 'Visible tiled marks & encrypted lossless LSB codec.',
    keyHint: '4',
    Icon: Stamp,
  },
];

export function EmptyState() {
  const loadImageBuffer = useWorkspaceStore((s) => s.loadImageBuffer);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);
  const setError = useWorkspaceStore((s) => s.setError);
  const [generating, setGenerating] = useState(false);

  const handleLoadSample = async () => {
    setGenerating(true);
    try {
      const sample = await generateSampleLeakyPng();
      await loadImageBuffer(sample.buffer, sample.name, sample.mimeType);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to generate synthetic sample PNG.'
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 py-6 sm:py-10">
      <PanelCard padding="lg" className="flex flex-col items-center gap-6 text-center">
        <Dropzone className="w-full rounded-table border border-dashed border-border-ink bg-surface-2/50 px-6 py-12 transition-colors hover:bg-surface-2">
          <div className="mx-auto flex max-w-md flex-col items-center gap-4">
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-control border border-border-ink bg-accent text-accent-ink shadow-tactile">
              <ImageUp className="h-6 w-6" aria-hidden="true" />
            </span>

            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink-primary">
                Inspect &amp; clean images locally
              </h1>
              <p className="text-sm text-ink-secondary">
                Drop a PNG, JPEG, or WebP file here, click to browse, or paste a
                screenshot. Nothing leaves your browser.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-ink-secondary">
              <span className="inline-flex items-center gap-1.5 rounded-control border border-border-subtle bg-surface-1 px-3 py-1 tabular-mono">
                <ClipboardPaste className="h-3.5 w-3.5 text-ink-primary" aria-hidden="true" />
                Ctrl+V / Cmd+V
              </span>
              <span className="inline-flex items-center rounded-control border border-border-subtle bg-surface-1 px-3 py-1 tabular-mono">
                0 B Uploaded
              </span>
              <span className="inline-flex items-center rounded-control border border-border-subtle bg-surface-1 px-3 py-1 tabular-mono">
                PNG · JPEG · WebP
              </span>
            </div>
          </div>
        </Dropzone>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Dropzone className="inline-flex">
            <ActionButton
              variant="primary"
              size="lg"
              icon={<ImageUp className="h-4 w-4" aria-hidden="true" />}
              tabIndex={-1}
            >
              Choose Image
            </ActionButton>
          </Dropzone>

          <ActionButton
            variant="secondary"
            size="lg"
            isLoading={generating}
            icon={<FlaskConical className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void handleLoadSample()}
          >
            Try Sample Leaky Image
          </ActionButton>
        </div>
      </PanelCard>

      <DataTableFrame>
        <div className="grid grid-cols-1 divide-y divide-border-subtle sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {TOOL_HIGHLIGHTS.map(({ tab, title, desc, keyHint, Icon }, idx) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`flex flex-col items-start gap-2 p-4 text-left transition-colors hover:bg-surface-2 cursor-pointer ${
                idx >= 2 ? 'sm:border-t sm:border-border-subtle lg:border-t-0' : ''
              } ${idx % 2 === 1 ? 'sm:border-l sm:border-border-subtle' : ''}`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-border-ink bg-surface-1 text-ink-primary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <kbd className="tabular-mono text-[11px] font-semibold text-ink-muted border border-border-subtle bg-surface-2 rounded-checkbox px-1.5 py-0.5">
                  {keyHint}
                </kbd>
              </div>
              <div>
                <p className="text-sm font-semibold text-ink-primary">{title}</p>
                <p className="mt-0.5 text-xs text-ink-secondary">{desc}</p>
              </div>
            </button>
          ))}
        </div>
      </DataTableFrame>
    </div>
  );
}
