import { useLanguage } from '../../i18n';
import { Credentials } from './Credentials';
import { useEvidence } from '../../components/layout/caseState';
import { useState } from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import { ActionButton } from '../../components/common/ActionButton';
import { PanelCard } from '../../components/common/PanelCard';
import { PrivacyBadge } from '../../components/common/PrivacyBadge';
import type { InspectResult } from '../../types/metadata';

export function RiskSummaryCard({ report, onStripClick }: { report: InspectResult; onStripClick: () => void }) {
  const { t, label: translate } = useLanguage();
  const { metadata: m, risk, evidence: e } = report;
  const [expanded, setExpanded] = useState(false);
  const {c2pa}=useEvidence();
  const exposure = { safe: 'Low', caution: 'Medium', high: 'High' }[risk.level];
  const j = e.jpeg;
  const gps = m.gps;
  const fields = [m.device, m.dateTaken, m.software].filter(Boolean);
  const segments = m.binaryChunks.filter(c => c.type !== 'Trailing');
  const chunks = [...new Set(segments.map(c => c.type.split(' ')[0]))];
  const frame = [j?.frame, j?.bitDepth && j.bitDepth + ' bit', j?.subsampling,
    j?.bpp && j.bpp.toFixed(2) + ' bits/pixel', j?.compressionRatio && j.compressionRatio.toFixed(2) + ':1'].filter(Boolean);
  const badCrc = m.binaryChunks.filter(c => c.isValidCrc === false).length;
  return (
    <>
      <PanelCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold">{t('Provenance Verdict')}</h1>
          <PrivacyBadge level={risk.level} label={t('Privacy Exposure') + ' · ' + translate(exposure)} size="md" />
        </div>
        <p className="text-sm leading-relaxed">{report.summary?.verdict}</p>
        <div className="flex items-center gap-4">
          <span className="shrink-0 whitespace-nowrap font-mono text-3xl font-semibold">{risk.score}<span className="text-sm text-ink-secondary">/100</span></span>
          <p className="text-sm leading-relaxed">{m.totalTagCount} metadata fields · {m.fileSizeBytes.toLocaleString()} bytes</p>
        </div>
        <Credentials />
        <ActionButton variant="primary" aria-expanded={expanded} className="w-full"
          onClick={() => setExpanded(!expanded)} icon={<BookOpen size={16} />}>
          {expanded ? t('Hide summary') : t('Summarize in Plain English')}
        </ActionButton>
        {expanded && <div className="space-y-3 rounded-table bg-surface-2 p-4 text-sm leading-relaxed">
          {report.summary?.paragraphs.map((text, index) => <p key={index} className={text.startsWith('Local AI Check') ? 'border-t border-border-subtle pt-3' : undefined}>
            {text}
            {report.stats && index === 1 &&
              ` The image measures ${report.stats.width} × ${report.stats.height} pixels.`}
          </p>)}
        </div>}
        <ActionButton onClick={onStripClick}>
          {t('Sanitize this image')} <ArrowRight size={16} />
        </ActionButton>
      </PanelCard>
      <section className="terminal space-y-2" aria-label="Matrix telemetry">
        <h2 className="flex justify-between gap-2 border-b border-signal/30 pb-2 font-semibold text-signal">
          <span>{t('TECHNICAL DETAILS')}</span>
          <span>{m.format.toUpperCase()} / {m.totalTagCount} FIELDS</span>
        </h2>
        <p><span className="text-signal">[PROCESSING]</span> {report.summary?.verdict}</p>
        {risk.findings.map(f => <details key={f.id}>
          <summary className={f.severity === 'high' ? 'text-leak' : 'text-caution'}>
            [LEAK] {f.title}
          </summary>
          <p className="py-2">{f.detail}</p>
        </details>)}
        {gps && <p className="text-leak">[GPS] {gps.latitude}, {gps.longitude} {gps.altitude !== undefined && '· ' + gps.altitude + ' m'}
          {' '}<a className="inline-flex min-h-11 items-center underline" href={gps.googleMapsUrl} rel="noopener noreferrer" target="_blank">Open in Google Maps (shares coordinates)</a>
        </p>}
        {fields.length > 0 && <p><span className="text-signal">[TAGS]</span> {fields.join(' · ')}</p>}
        {e.filenameLeaks.length > 0 && <p className="break-all"><span className="text-caution">[FILE]</span> {report.filename}</p>}
        {e.captureMode && <p><span className="text-caution">[MODE]</span> {e.captureMode}</p>}
        {e.filenameLeaks.map(leak => <p key={leak}><span className="text-caution">[NAME]</span> {leak}</p>)}
        {e.timezone && <p><span className="text-caution">[TIMEZONE]</span> {e.timezone}</p>}
        {e.colorProfile && <p><span className="text-signal">[ICC]</span> {e.colorProfile}</p>}
        {e.auxiliary?.map(marker => <p key={marker}><span className="text-signal">[AUX]</span> {marker}</p>)}
        {e.aiMarkers.filter(m=>!c2pa || !m.includes('C2PA')).map(marker => <p key={marker}><span className="text-caution">[MARKER]</span> {marker}</p>)}
        {!!j?.tables.length && <p><span className="text-signal">[DQT]</span> {j.tables.length} tables
          {j.quality && (j.standard ? ' · IJG standard ~' + j.quality + '%' : ' · Custom ~' + j.quality + '% IJG equivalent')}
          {j.rmse !== undefined && ' · RMSE ' + j.rmse.toFixed(2)}</p>}
        {frame.length > 0 && <p><span className="text-signal">[SOF]</span> {frame.join(' · ')}</p>}
        {chunks.length > 0 && <p><span className="text-signal">[CHUNK]</span> {segments.length} {j ? 'segments' : 'chunks'} · {chunks.slice(0,20).join('/')}</p>}
        {badCrc > 0 && <p className="text-leak">[CRC] {badCrc} invalid or incomplete chunks</p>}
        {(e.trailing || (chunks.length > 0 && m.format !== 'unknown')) && <p className={e.trailing ? 'text-caution' : 'text-signal'}>
          [TAIL] {e.trailing ?
            e.trailing.bytes + ' appended bytes · ' + e.trailing.kind : '0 trailing bytes detected'}
        </p>}
        {e.trailing && <p>0x{e.trailing.offset.toString(16)} · {e.trailing.hex}<br/>{e.trailing.ascii}</p>}
        <p className="border-t border-signal/30 pt-2 break-all"><span className="text-signal">[SHA-256]</span><br />{report.sha256}</p>
      </section>
    </>
  );
}
