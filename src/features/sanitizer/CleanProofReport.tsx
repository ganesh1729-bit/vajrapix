import { AlertTriangle, CheckCircle2, Download, ShieldCheck } from 'lucide-react';
import { ActionButton } from '../../components/common/ActionButton';
import { DataTableFrame, PanelCard } from '../../components/common/PanelCard';
import type { CleanProofReport as CleanProofData, SanitizeResult } from '../../types/image';
import { formatBytes } from '../../utils/format';

interface CleanProofReportProps {
  result: SanitizeResult;
  proof: CleanProofData;
  durationMs: number;
  downloadName: string;
  onDownload: () => void;
}

export function CleanProofReport({
  result,
  proof,
  durationMs,
  downloadName,
  onDownload,
}: CleanProofReportProps) {
  const isClean = proof.isVerifiedClean;
  const savingsLabel =
    result.savingsPercent >= 0
      ? `-${result.savingsPercent}%`
      : `+${Math.abs(result.savingsPercent)}%`;

  return (
    <PanelCard
      padding="md"
      className={`flex flex-col gap-4 ${
        isClean ? 'border-accent' : 'border-warning'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          {isClean ? (
            <ShieldCheck className="h-5 w-5 text-accent shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-warning shrink-0" aria-hidden="true" />
          )}
          <div>
            <h3 className="text-sm font-semibold text-ink-primary">
              {isClean ? 'Verified Clean Proof' : 'Residual Warnings Found'}
            </h3>
            <p className="tabular-mono text-[11px] text-ink-secondary">
              Re-parsed independently in {durationMs} ms
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-control border px-2.5 py-0.5 text-[11px] font-semibold ${
            isClean
              ? 'border-accent bg-accent-soft text-ink-primary'
              : 'border-warning bg-warning-soft text-ink-primary'
          }`}
        >
          {isClean ? 'Verified Clean' : 'Check Output'}
        </span>
      </div>

      {/* Before → After Strip */}
      <DataTableFrame>
        <div className="grid grid-cols-3 divide-x divide-border-subtle text-center">
          <div className="p-3">
            <p className="tabular-mono text-base font-semibold text-ink-primary">
              {proof.originalTagCount} → {proof.remainingTagCount}
            </p>
            <p className="text-[11px] text-ink-secondary">Tags</p>
          </div>
          <div className="p-3">
            <p className="tabular-mono text-base font-semibold text-ink-primary">
              {proof.privacySegmentsBefore} → {proof.privacySegmentsAfter}
            </p>
            <p className="text-[11px] text-ink-secondary">Chunks</p>
          </div>
          <div className="p-3">
            <p
              className={`tabular-mono text-base font-semibold ${
                result.savingsPercent >= 0 ? 'text-accent' : 'text-ink-primary'
              }`}
            >
              {savingsLabel}
            </p>
            <p className="text-[11px] text-ink-secondary">Size Delta</p>
          </div>
        </div>
      </DataTableFrame>

      <div className="flex items-center justify-between text-xs text-ink-secondary tabular-mono">
        <span>
          {formatBytes(result.originalBytes)} → {formatBytes(result.outputBytes)}
        </span>
        <span>
          {result.width} × {result.height} px
        </span>
      </div>

      {proof.removedFields.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
            Removed Fields ({proof.removedFields.length})
          </p>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-auto editorial-scroll">
            {proof.removedFields.map((field) => (
              <span
                key={field}
                className="inline-flex items-center gap-1 rounded-control border border-border-subtle bg-surface-2 px-2 py-0.5 text-[11px] text-ink-primary"
              >
                <CheckCircle2 className="h-3 w-3 text-accent shrink-0" aria-hidden="true" />
                {field}
              </span>
            ))}
          </div>
        </div>
      )}

      {proof.residualWarnings.length > 0 && (
        <ul className="space-y-1 rounded-table border border-warning bg-warning-soft p-3 text-xs text-ink-primary">
          {proof.residualWarnings.map((w) => (
            <li key={w}>• {w}</li>
          ))}
        </ul>
      )}

      <div className="space-y-1.5">
        <ActionButton
          variant="primary"
          size="lg"
          className="w-full"
          icon={<Download className="h-4 w-4" aria-hidden="true" />}
          onClick={onDownload}
        >
          Download Clean Image
        </ActionButton>
        <p className="text-center tabular-mono text-[11px] text-ink-muted truncate">
          {downloadName}
        </p>
      </div>
    </PanelCard>
  );
}
