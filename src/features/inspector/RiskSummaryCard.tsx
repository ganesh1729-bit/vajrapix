import { ArrowRight, Check, Copy, Download, FileWarning, Fingerprint, Info } from 'lucide-react';
import { useState } from 'react';
import { ActionButton } from '../../components/common/ActionButton';
import { DataTableFrame, PanelCard } from '../../components/common/PanelCard';
import { PrivacyBadge } from '../../components/common/PrivacyBadge';
import type { ParsedMetadata, PrivacyRiskReport } from '../../types/metadata';
import { copyTextToClipboard } from '../../utils/format';
import type { FilenameLeakAnalysis, ProvenanceHint } from './detectiveHelpers';

interface RiskSummaryCardProps {
  metadata: ParsedMetadata;
  risk: PrivacyRiskReport;
  filenameAnalysis: FilenameLeakAnalysis;
  provenance: ProvenanceHint;
  sha256: string;
  onStripClick: () => void;
  onExportJson: () => void;
}

export function RiskSummaryCard({
  metadata,
  risk,
  filenameAnalysis,
  provenance,
  sha256,
  onStripClick,
  onExportJson,
}: RiskSummaryCardProps) {
  const [copiedHash, setCopiedHash] = useState(false);

  const handleCopyHash = async () => {
    if (!sha256) return;
    if (await copyTextToClipboard(sha256)) {
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 1800);
    }
  };

  const scoreTone =
    risk.level === 'high'
      ? 'text-danger'
      : risk.level === 'caution'
        ? 'text-warning'
        : 'text-accent';

  return (
    <PanelCard padding="md" className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-ink-primary">
            Forensic Dossier
          </h2>
          <p className="text-xs text-ink-secondary">{provenance.label}</p>
        </div>
        <PrivacyBadge level={risk.level} size="md" />
      </div>

      {/* Metrics Strip */}
      <DataTableFrame>
        <div className="grid grid-cols-3 divide-x divide-border-subtle text-center">
          <div className="p-3">
            <p className={`tabular-mono text-2xl font-semibold ${scoreTone}`}>
              {risk.score}
            </p>
            <p className="text-[11px] text-ink-secondary">Risk / 100</p>
          </div>
          <div className="p-3">
            <p className="tabular-mono text-2xl font-semibold text-ink-primary">
              {metadata.totalTagCount}
            </p>
            <p className="text-[11px] text-ink-secondary">Entries</p>
          </div>
          <div className="p-3">
            <p className="tabular-mono text-2xl font-semibold text-ink-primary">
              {metadata.binaryChunks.length}
            </p>
            <p className="text-[11px] text-ink-secondary">Chunks</p>
          </div>
        </div>
      </DataTableFrame>

      {/* Summary & Provenance Note */}
      <div className="space-y-2 text-xs">
        <p className="font-medium text-ink-primary leading-relaxed">{risk.summary}</p>
        <div className="flex items-start gap-2 rounded-table border border-border-subtle bg-surface-2 px-3 py-2 text-ink-secondary">
          <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-ink-primary" aria-hidden="true" />
          <span>{provenance.detail}</span>
        </div>
      </div>

      {/* Combined Findings List */}
      {(risk.findings.length > 0 || filenameAnalysis.warnings.length > 0) && (
        <ul className="space-y-1.5">
          {risk.findings.map((f) => (
            <li
              key={f.id}
              className="flex items-start gap-2 rounded-table border border-border-subtle bg-surface-1 px-3 py-2 text-xs"
            >
              <span
                className={`mt-1.5 h-2 w-2 shrink-0 rounded-control ${
                  f.severity === 'high'
                    ? 'bg-danger'
                    : f.severity === 'caution'
                      ? 'bg-warning'
                      : 'bg-accent'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-semibold text-ink-primary">{f.title}</p>
                <p className="text-ink-secondary">{f.detail}</p>
              </div>
            </li>
          ))}
          {filenameAnalysis.warnings.map((warn, idx) => (
            <li
              key={`fn-${idx}`}
              className="flex items-start gap-2 rounded-table border border-warning bg-warning-soft px-3 py-2 text-xs text-ink-primary"
            >
              <FileWarning className="h-3.5 w-3.5 shrink-0 mt-0.5 text-warning" aria-hidden="true" />
              <span>{warn}</span>
            </li>
          ))}
        </ul>
      )}

      {/* SHA-256 Digest Chip */}
      <div className="flex items-center justify-between gap-2 rounded-control border border-border-ink bg-surface-2 px-3 py-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <Fingerprint className="h-3.5 w-3.5 shrink-0 text-ink-primary" aria-hidden="true" />
          <span className="tabular-mono text-[11px] text-ink-primary truncate" title={sha256}>
            {sha256 ? `${sha256.slice(0, 18)}…${sha256.slice(-10)}` : 'Hashing…'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyHash()}
          disabled={!sha256}
          aria-label="Copy SHA-256 hash"
          className="inline-flex items-center gap-1 rounded-control border border-border-ink bg-surface-1 px-2 py-0.5 text-[11px] font-semibold text-ink-primary tactile-press-sm cursor-pointer disabled:opacity-50"
        >
          {copiedHash ? (
            <>
              <Check className="h-3 w-3 text-accent" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" />
              SHA-256
            </>
          )}
        </button>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton
          variant="primary"
          className="flex-1"
          icon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
          onClick={onStripClick}
        >
          Strip All Metadata
        </ActionButton>
        <ActionButton
          variant="secondary"
          icon={<Download className="h-4 w-4" aria-hidden="true" />}
          onClick={onExportJson}
        >
          JSON
        </ActionButton>
      </div>
    </PanelCard>
  );
}
