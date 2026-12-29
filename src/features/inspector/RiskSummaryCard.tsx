import { ArrowRight } from 'lucide-react';
import { ActionButton } from '../../components/common/ActionButton';
import { PanelCard } from '../../components/common/PanelCard';
import { PrivacyBadge } from '../../components/common/PrivacyBadge';
import type { InspectResult } from '../../types/metadata';

export function RiskSummaryCard({ report, onStripClick }: { report: InspectResult; onStripClick: () => void }) {
  const { metadata: m, risk, evidence: e } = report;
  const j = e.jpeg;
  const gps = m.gps;
  const warnings = e.filenameLeaks.length > 0;
  const badCrc = m.binaryChunks.filter(c => c.isValidCrc === false).length;
  return (
    <>
      <PanelCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold">Verdict &amp; provenance</h1>
          <PrivacyBadge level={risk.level} size="md" />
        </div>
        <div className="flex items-center gap-4">
          <span className="shrink-0 whitespace-nowrap font-mono text-3xl font-semibold">{risk.score}<span className="text-sm text-ink-secondary">/100</span></span>
          <p className="text-sm leading-relaxed">{risk.summary}</p>
        </div>
        {warnings && <p className="text-sm font-semibold text-warning">Filename also reveals details. Rename before sharing.</p>}
        <ActionButton variant="primary" onClick={onStripClick}>
          Sanitize this image <ArrowRight size={16} />
        </ActionButton>
      </PanelCard>
      <section className="terminal space-y-2" aria-label="Matrix telemetry">
        <h2 className="flex justify-between gap-2 border-b border-signal/30 pb-2 font-semibold text-signal">
          <span>TELEMETRY</span>
          <span>{m.format.toUpperCase()} / {m.totalTagCount} FIELDS</span>
        </h2>
        {risk.findings.map(f => <details key={f.id}>
          <summary className={f.severity === 'high' ? 'text-leak' : 'text-caution'}>
            [LEAK] {f.title}
          </summary>
          <p className="py-2">{f.detail}</p>
        </details>)}
        {gps && <p className="text-leak">[GPS] {gps.latitude}, {gps.longitude} {gps.altitude !== undefined && '· ' + gps.altitude + ' m'}
          {' '}<a className="underline" href={gps.googleMapsUrl} rel="noopener noreferrer" target="_blank">Open in Google Maps (shares coordinates)</a>
        </p>}
        <p><span className="text-signal">[EXIF]</span> {[m.device, m.dateTaken, m.software].filter(Boolean).join(' · ') || 'No device, date or software identified'}</p>
        {e.filenameLeaks.map(leak => <p key={leak}><span className="text-caution">[NAME]</span> {leak}</p>)}
        {e.timezone && <p><span className="text-caution">[TIMEZONE]</span> {e.timezone}</p>}
        {e.aiMarkers.map(marker => <p key={marker}><span className="text-caution">[MARKER]</span> {marker}</p>)}
        {j && <>
          <p><span className="text-signal">[DQT]</span> {j.tables.length} tables · {j.quality ? 'estimated quality ' + j.quality + '%' : 'unknown quality'}</p>
          <p><span className="text-signal">[SOF]</span> {j.frame ?? 'Unavailable'} · {j.bitDepth ?? '?'} bit · {j.subsampling ?? 'unknown sampling'}</p>
        </>}
        <p><span className="text-signal">[ENCODER]</span> {e.encoder}</p>
        <p><span className="text-signal">[CHUNK]</span> {m.binaryChunks.length} blocks · {m.binaryChunks.slice(0, 8).map(c => c.type.split(' ')[0]).join(' ')}{m.binaryChunks.length > 8 && ' …'}</p>
        {badCrc > 0 && <p className="text-leak">[CRC] {badCrc} invalid or incomplete chunks</p>}
        {m.format !== 'unknown' && <p className={e.trailing ? 'text-caution' : 'text-signal'}>
          [{j ? 'EOI' : m.format === 'png' ? 'IEND' : 'RIFF'}] {e.trailing ?
            e.trailing.bytes + ' appended bytes · ' + e.trailing.kind : 'No appended bytes detected'}
        </p>}
        {e.trailing && <p>0x{e.trailing.offset.toString(16)} · {e.trailing.hex}<br/>{e.trailing.ascii}</p>}
        <p className="border-t border-signal/30 pt-2 break-all"><span className="text-signal">[SHA-256]</span><br />{report.sha256}</p>
      </section>
    </>
  );
}
