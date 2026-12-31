import { useLanguage } from '../../i18n';
import { SharePhoto } from '../../components/common/SharePhoto';
import { Download } from 'lucide-react';
import { ActionButton } from '../../components/common/ActionButton';
import type { CleanProofReport as CleanProofData, SanitizeResult } from '../../types/image';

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
  const { t } = useLanguage();
  const isClean = proof.isVerifiedClean;
  const saved = result.originalBytes - result.outputBytes;
  return (
    <section className="space-y-4" aria-label="Clean Proof">
      <div className="terminal space-y-2" role="status">
        <h3 className={isClean ? 'text-signal font-bold' : 'text-caution font-bold'}>
          {isClean ? '[CLEAN] Verified Clean' : '[CHECK] Verification failed'}
        </h3>
        <p className="font-semibold text-base">
          {proof.originalTagCount} tags → {proof.remainingTagCount} tags
        </p>
        <p>Privacy chunks {proof.privacySegmentsBefore} → {proof.privacySegmentsAfter}</p>
        <p>{result.originalBytes.toLocaleString()} → {result.outputBytes.toLocaleString()} bytes</p>
        <p>{Math.abs(saved).toLocaleString()} bytes {saved >= 0 ? 'saved' : 'added'} ({Math.abs(result.savingsPercent)}%)</p>
        <p>{result.width} × {result.height} px · Encoded and checked in {durationMs} ms</p>
        {proof.removedFields.length > 0 && (
          <details>
            <summary className="text-signal py-2">Removed fields ({proof.removedFields.length})</summary>
            <ul>{proof.removedFields.map((field, i) => <li key={i}>− {field}</li>)}</ul>
          </details>
        )}
        {proof.residualWarnings.map(warning => (
          <p key={warning} className="text-caution">{warning}</p>
        ))}
      </div>
      {isClean && (
        <div className="space-y-2">
          <ActionButton variant="primary" className="w-full" icon={<Download size={16} />} onClick={onDownload}>
            {t('Download Clean Image')}
          </ActionButton>
          <SharePhoto requireOutput />
          <p className="tabular-mono text-center text-xs text-ink-secondary">{downloadName}</p>
        </div>
      )}
    </section>
  );
}
