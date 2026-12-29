import { ChevronDown, ChevronRight, Layers } from 'lucide-react';
import { useState } from 'react';
import { DataTableFrame, PanelCard } from '../../components/common/PanelCard';
import type { BinaryChunkInfo } from '../../types/metadata';
import { formatBytes } from '../../utils/format';

export function BinaryChunksPanel({ chunks }: { chunks: BinaryChunkInfo[] }) {
  const [expanded, setExpanded] = useState(false);

  if (chunks.length === 0) return null;

  const privacyCount = chunks.filter((c) => c.isPrivacyMetadata).length;

  return (
    <PanelCard padding="none">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left cursor-pointer hover:bg-surface-2/60 rounded-panel"
      >
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-ink-primary" aria-hidden="true" />
          <span className="text-sm font-semibold text-ink-primary">
            Raw Binary Chunks / Segments
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="tabular-mono text-[11px] font-semibold text-ink-secondary">
            {chunks.length} total · {privacyCount} privacy
          </span>
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-ink-primary" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 text-ink-primary" aria-hidden="true" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-border-ink p-4">
          <DataTableFrame>
            <div className="max-h-72 overflow-auto editorial-scroll">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead className="sticky top-0 bg-surface-2 border-b border-border-ink">
                  <tr className="text-[10px] uppercase tracking-wider text-ink-secondary">
                    <th className="px-3 py-2 font-semibold">Type</th>
                    <th className="px-3 py-2 font-semibold">Offset</th>
                    <th className="px-3 py-2 font-semibold">Size</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {chunks.map((chunk, i) => (
                    <tr key={`${chunk.type}-${chunk.offset}-${i}`} className="align-top">
                      <td className="px-3 py-2">
                        <span className="tabular-mono font-semibold text-ink-primary">
                          {chunk.type}
                        </span>
                        {chunk.preview && (
                          <p className="mt-0.5 tabular-mono text-[10px] text-ink-secondary break-all">
                            {chunk.preview}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2 tabular-mono text-ink-secondary">
                        0x{chunk.offset.toString(16).toUpperCase()}
                      </td>
                      <td className="px-3 py-2 tabular-mono text-ink-secondary">
                        {formatBytes(chunk.length)}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {chunk.isPrivacyMetadata ? (
                          <span className="rounded-control border border-warning bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-ink-primary">
                            Metadata
                          </span>
                        ) : (
                          <span className="rounded-control border border-border-subtle bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-secondary">
                            Structural
                          </span>
                        )}
                        {chunk.isValidCrc === false && (
                          <span className="ml-1 rounded-control border border-danger bg-danger-soft px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                            Bad CRC
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataTableFrame>
        </div>
      )}
    </PanelCard>
  );
}
