import { Check, Copy, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DataTableFrame, PanelCard } from '../../components/common/PanelCard';
import { TactileInput } from '../../components/common/TactileInput';
import type { MetadataCategory, MetadataEntry } from '../../types/metadata';
import { copyTextToClipboard } from '../../utils/format';

type CategoryFilter = 'all' | MetadataCategory;

const FILTER_PILLS: ReadonlyArray<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'location', label: 'GPS' },
  { id: 'device', label: 'Device' },
  { id: 'software', label: 'Software' },
  { id: 'datetime', label: 'Dates' },
  { id: 'camera', label: 'Camera' },
  { id: 'other', label: 'Binary/Other' },
];

interface MetadataTableProps {
  entries: MetadataEntry[];
  onLoadSample?: () => void;
}

export function MetadataTable({ entries }: MetadataTableProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (!q) return true;
      return (
        entry.label.toLowerCase().includes(q) ||
        entry.key.toLowerCase().includes(q) ||
        entry.value.toLowerCase().includes(q)
      );
    });
  }, [entries, query, category]);

  const handleCopy = async (entry: MetadataEntry) => {
    if (await copyTextToClipboard(entry.value)) {
      setCopiedKey(entry.key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    }
  };

  return (
    <PanelCard padding="md" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink-primary">
          Metadata Entries
        </h3>
        <span className="tabular-mono text-[11px] font-semibold text-ink-secondary">
          {filtered.length} / {entries.length}
        </span>
      </div>

      {entries.length > 0 && (
        <>
          <TactileInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter tag name or value…"
            leadingIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
            aria-label="Search metadata entries"
          />

          <div className="flex flex-wrap gap-1.5">
            {FILTER_PILLS.map((pill) => {
              const active = category === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setCategory(pill.id)}
                  className={`rounded-control border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    active
                      ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                      : 'bg-surface-2 text-ink-secondary border-border-subtle hover:text-ink-primary'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </>
      )}

      {entries.length === 0 ? (
        <div className="rounded-table border border-border-subtle bg-surface-2 px-4 py-4 text-xs text-ink-secondary leading-relaxed space-y-1.5">
          <p className="font-semibold text-ink-primary">
            No privacy metadata entries found.
          </p>
          <p>
            If this image came from WhatsApp, Instagram, or a screenshot, those apps
            usually strip EXIF automatically. To inspect a rich file, load an
            original camera JPEG via USB/Drive or try the built-in sample image.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-xs text-ink-secondary py-2">
          No entries match the current search/filter.
        </p>
      ) : (
        <DataTableFrame>
          <div className="max-h-96 overflow-auto editorial-scroll">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-surface-2 border-b border-border-ink">
                <tr className="text-[11px] uppercase tracking-wider text-ink-secondary">
                  <th className="px-3 py-2 font-semibold">Tag</th>
                  <th className="px-3 py-2 font-semibold">Value</th>
                  <th className="px-2 py-2 w-8" aria-label="Copy" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filtered.map((entry) => (
                  <tr
                    key={entry.key}
                    className="align-top hover:bg-surface-2/60"
                  >
                    <td className="px-3 py-2">
                      <div className="font-semibold text-ink-primary">
                        {entry.label}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] uppercase text-ink-muted">
                          {entry.category}
                        </span>
                        {entry.isSensitive && (
                          <span className="rounded-control border border-danger bg-danger-soft px-1.5 text-[9px] font-semibold text-danger">
                            Sensitive
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 tabular-mono text-[11px] text-ink-primary break-all">
                      {entry.value}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void handleCopy(entry)}
                        title="Copy value"
                        aria-label={`Copy ${entry.label}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-control border border-transparent hover:border-border-ink hover:bg-surface-1 text-ink-secondary hover:text-ink-primary cursor-pointer"
                      >
                        {copiedKey === entry.key ? (
                          <Check className="h-3 w-3 text-accent" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DataTableFrame>
      )}
    </PanelCard>
  );
}
