import { AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PanelCard } from '../../components/common/PanelCard';
import type { ExtractedThumbnail } from '../../types/metadata';
import { formatBytes } from '../../utils/format';

export function LeakedThumbnailBox({ thumbnail, ratio }: { thumbnail: ExtractedThumbnail; ratio?: number }) {
  const [mismatch, warn] = useState(false);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    const copy = new Uint8Array(thumbnail.bytes);
    const url = URL.createObjectURL(new Blob([copy], { type: thumbnail.mimeType }));
    setThumbUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [thumbnail]);

  return (
    <PanelCard padding="md" className="border-danger bg-danger-soft/50 space-y-3">
      <div className="flex items-start gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-danger" aria-hidden="true" />
        <div>
          <h3 className="text-sm font-semibold text-ink-primary">
            Leaked EXIF Preview Thumbnail
          </h3>
          <p className="text-xs text-ink-secondary">
            Some editors crop the main image without updating this embedded preview —
            sensitive areas cropped out of sight may still be visible here.
          </p>
        </div>
      </div>

      {thumbUrl && (
        <div className="overflow-hidden rounded-table border border-border-ink bg-matrix p-2 flex flex-col items-center gap-2">
          <img
            src={thumbUrl}
            onLoad={({ currentTarget: img }) => {
              if (ratio) warn(Math.abs(img.naturalWidth / img.naturalHeight / ratio - 1) > 0.02);
            }}
            alt="Hidden embedded EXIF preview thumbnail"
            className="max-h-44 w-auto rounded-checkbox object-contain"
          />
          {mismatch && <p className="text-xs text-caution">The preview has a different aspect ratio. Check for a crop or rotation.</p>}
          <span className="tabular-mono text-[11px] text-value">
            {thumbnail.width && thumbnail.height
              ? `${thumbnail.width}×${thumbnail.height} px · `
              : ''}
            {formatBytes(thumbnail.sizeBytes)} · JPEG IFD1
          </span>
        </div>
      )}
    </PanelCard>
  );
}
