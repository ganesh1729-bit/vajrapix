import { Check, Copy, ExternalLink, MapPin, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PanelCard } from '../../components/common/PanelCard';
import type { ExtractedThumbnail, GpsCoordinates } from '../../types/metadata';
import { copyTextToClipboard, formatBytes } from '../../utils/format';

export function GpsLeakCard({ gps }: { gps?: GpsCoordinates }) {
  const [copied, setCopied] = useState(false);

  if (!gps) {
    return (
      <PanelCard padding="sm">
        <div className="flex items-center gap-2.5 text-xs font-medium text-ink-primary">
          <ShieldCheck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <span>No GPS coordinates detected in file headers.</span>
        </div>
      </PanelCard>
    );
  }

  const coordText = `${gps.latitude.toFixed(6)}, ${gps.longitude.toFixed(6)}`;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${gps.latitude}&mlon=${gps.longitude}#map=16/${gps.latitude}/${gps.longitude}`;

  const handleCopy = async () => {
    if (await copyTextToClipboard(coordText)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <PanelCard padding="md" className="border-danger bg-danger-soft/50 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink-primary">GPS Location Leak</h3>
        </div>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-control border border-border-ink bg-surface-1 px-2.5 py-1 text-[11px] font-semibold text-ink-primary tactile-press-sm cursor-pointer"
        >
          {copied ? <Check className="h-3 w-3 text-accent" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      <div className="rounded-table border border-border-ink bg-surface-1 px-3 py-2 tabular-mono text-xs text-ink-primary">
        <p className="font-semibold">{coordText}</p>
        {gps.altitude !== undefined && (
          <p className="text-[11px] text-ink-secondary mt-0.5">
            Altitude: {gps.altitude.toFixed(2)} m
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={gps.googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-control border border-border-ink bg-surface-1 px-3 py-1.5 text-xs font-semibold text-ink-primary tactile-press-sm"
        >
          Google Maps
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
        <a
          href={osmUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-control border border-border-ink bg-surface-1 px-3 py-1.5 text-xs font-semibold text-ink-primary tactile-press-sm"
        >
          OpenStreetMap
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    </PanelCard>
  );
}

export function LeakedThumbnailBox({ thumbnail }: { thumbnail: ExtractedThumbnail }) {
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
        <div className="overflow-hidden rounded-table border border-border-ink bg-surface-canvas p-2 flex flex-col items-center gap-2">
          <img
            src={thumbUrl}
            alt="Hidden embedded EXIF preview thumbnail"
            className="max-h-44 w-auto rounded-checkbox object-contain"
          />
          <span className="tabular-mono text-[11px] text-ink-muted">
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
