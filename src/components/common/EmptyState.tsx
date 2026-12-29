import { FeatureGuide } from './FeatureGuide';
import {

  ArrowRightLeft,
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
import { PanelCard } from './PanelCard';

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
    desc: 'Remove metadata and verify the exported image.',
    keyHint: '2',
    Icon: Eraser,
  },
  {
    tab: 'forensics',
    title: 'Forensics',
    desc: 'Explore bit planes, contrast, frequency and JPEG error levels.',
    keyHint: '3',
    Icon: ScanEye,
  },
  {
    tab: 'watermark',
    title: 'Watermark',
    desc: 'Add text or a logo, or hide an encrypted message in a PNG.',
    keyHint: '4',
    Icon: Stamp,
  },
  {
    tab: 'convert', title: 'Convert', desc: 'Resize an image or export it as JPEG, PNG, WebP or ICO.',
    keyHint: '5', Icon: ArrowRightLeft,
  },
];

export function EmptyState() {
  const loadImageBuffer = useWorkspaceStore((s) => s.loadImageBuffer);
  const active = useWorkspaceStore((s) => s.activeTab);
  const setError = useWorkspaceStore((s) => s.setError);
  const [generating, setGenerating] = useState(false);

  const handleLoadSample = async () => {
    setGenerating(true);
    try {
      const sample = await generateSampleLeakyPng();
      if (useWorkspaceStore.getState().previewUrl) return;
      await loadImageBuffer(sample.buffer, sample.name, sample.mimeType);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to generate synthetic sample PNG.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const tool = TOOL_HIGHLIGHTS.find(item => item.tab === active)!;
  return (
    <div className="mx-auto my-auto w-full max-w-[1440px] py-3 sm:py-8">
      <div className="flex items-center gap-2 mb-4 font-mono text-xs uppercase tracking-widest">
        <tool.Icon size={18} /> {tool.title} / 0{tool.keyHint}
      </div>
      <PanelCard padding="none">
        <div className="relative p-6 sm:p-12">
          <div className="specimen absolute right-[7%] top-1/2 hidden size-40 lg:size-56 -translate-y-1/2 items-center justify-center lg:flex" aria-hidden="true">
            <img src="/logo-mark.svg" alt="" className="size-24 lg:size-32" />
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight">Drop an image here</h1>
          <p className="mt-4 max-w-xl text-ink-secondary">{tool.desc}</p>
          <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
            <Dropzone className="inline-flex gap-2 bg-accent text-accent-ink hover:bg-accent-hover">
              <ImageUp size={18} /> Choose image
            </Dropzone>
            <ActionButton onClick={handleLoadSample} isLoading={generating} icon={<FlaskConical size={16} />}>
              Try sample leaky image
            </ActionButton>
          </div>
          <p className="mt-4 text-sm text-ink-secondary">Paste with Ctrl or ⌘ + V · PNG, JPEG, WebP, GIF or BMP</p>
        </div>
        <div className="terminal status-line flex gap-2"><span className="text-signal">[LOCAL]</span> Images stay on this device.</div>
      </PanelCard>
      <FeatureGuide />
    </div>
  );
}
