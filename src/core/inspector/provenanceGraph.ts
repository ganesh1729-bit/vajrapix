import type { InspectResult } from '../../types/metadata';
import type {
  AiDetectionResult, GraphNodeKind, ProvenanceGraphNode, ProvenanceGraphReport,
} from '../../types/v3';
import { analyzeOpticalMetadata } from '../forensics/opticalAnalysis';
import { buildFileJourney, recordedDevice } from './fileJourney';
import { buildOfflineMapPin } from './worldMapData';

// Fixed slots keep nodes stable as optional results arrive. At 1000×600
// each label has room for a 240×120 card centered on its anchor.
const positions: Record<GraphNodeKind, [number, number]> = {
  device: [160, 95], optics: [500, 95], location: [840, 95],
  timeline: [160, 300], image: [500, 300], encoding: [840, 300],
  platform: [160, 505], leak: [500, 505], ai: [840, 505],
};

export function buildProvenanceGraph(
  buffer: ArrayBuffer | Uint8Array, result: InspectResult, ai?: AiDetectionResult,
): ProvenanceGraphReport {
  const { metadata, evidence, risk } = result;
  const journey = buildFileJourney(buffer, result);
  const mapPin = buildOfflineMapPin(metadata);
  const optics = analyzeOpticalMetadata(metadata, buffer);
  const nodes: ProvenanceGraphNode[] = [];
  const edges: ProvenanceGraphReport['edges'] = [];
  const summaryNotes = [
    'Solid links show recorded data. Metadata can be edited and credential signatures were not checked.',
  ];

  function connect(target: GraphNodeKind, label: string, inferred: boolean) {
    const style = inferred ? 'dashed' : 'solid';
    edges.push({ id: target + '-' + style, source: 'image', target, label, style });
  }

  function add(kind: GraphNodeKind, label: string, details: string[], inferred = false,
    severity: ProvenanceGraphNode['severity'] = 'info') {
    const [x, y] = positions[kind];
    const values = details.filter(Boolean);
    if (!values.length) return;
    nodes.push({
      id: kind, kind, label, sublabel: values[0]!.slice(0, 36), details: values,
      x, y, severity, confidence: inferred ? 'inferred' : 'verified',
    });
    if (kind !== 'image') connect(kind, label, inferred);
  }

  const current = journey.at(-1)!;
  add('image', 'Image', [result.filename, ...current.evidence]);
  add('device', 'Device', [recordedDevice(result)]);
  add('optics', 'Optics', [
    optics.lensModel ?? '',
    optics.focalLengthMm ? optics.focalLengthMm + ' mm' : '',
    optics.focalLength35mm ? optics.focalLength35mm + ' mm equivalent' : '',
    optics.aperture ? 'f/' + optics.aperture : '',
    optics.iso ? 'ISO ' + optics.iso : '',
    optics.exposureTime ? optics.exposureTime + ' seconds' : '',
    optics.digitalZoomRatio ? optics.digitalZoomRatio + '× digital zoom' : '',
    optics.hasEmbeddedDepthMap ? optics.depthMapSource : '',
  ]);
  if (mapPin) add('location', 'Location', [mapPin.label, mapPin.regionHint ?? '', mapPin.accuracyNote], false, 'high');

  const dates = journey.flatMap(hop => hop.timestamp ? [hop.timestamp + ' · ' + hop.title] : []);
  if (metadata.dateTaken && !journey.some(h => h.timestamp === metadata.dateTaken))
    dates.push(metadata.dateTaken + ' · File timestamp');
  const zone = evidence.timezone;
  add('timeline', 'Timeline', [...dates, zone ? 'Inferred offset · ' + zone : ''], !dates.length);
  if (zone && dates.length) connect('timeline', 'Estimated offset', true);

  const jpeg = evidence.jpeg;
  add('encoding', 'Encoding', [
    metadata.format === 'unknown' ? '' : current.medium, jpeg?.frame ?? '', jpeg?.subsampling ?? '',
    jpeg?.quality ? 'Estimated quality ' + jpeg.quality : '',
    jpeg?.standard === false ? 'Custom quantization tables' : '', evidence.colorProfile ?? '',
  ]);

  const records = journey.filter(h => h.stage === 'edit').map(h => [h.medium, h.title, h.actor].join(' · '));
  if (metadata.software) records.push('Software · ' + metadata.software);
  records.push(...evidence.aiMarkers);
  const inferred = journey.find(h => h.confidence === 'inferred');
  add('platform', 'Provenance', [
    ...(inferred ? ['Possible processing · ' + inferred.actor, ...inferred.evidence] : []), ...records,
  ], !!inferred);
  if (inferred && records.length) connect('platform', 'Embedded records', false);
  if (inferred?.stage === 'share-inferred' && !journey.some(h => h.stage === 'capture'))
    summaryNotes.push('Sharing may have removed earlier metadata. The original device and route are unknown.');

  if (risk.findings.length) add('leak', 'Privacy leaks', [
    risk.findings.length + ' findings', ...risk.findings.map(f => f.title + ' · ' + f.detail),
  ], false, risk.level === 'high' ? 'high' : 'warn');
  if (ai) add('ai', 'AI assessment', [
    ai.verdict, ai.modelId, Math.round(ai.aiProbability * 100) + '% model estimate', ...ai.caveats,
  ], true);
  if (edges.some(edge => edge.style === 'dashed'))
    summaryNotes.push('Dashed links show estimates. They cannot confirm an app, time zone or origin.');
  if (journey.some(h => h.stage === 'edit'))
    summaryNotes.push('Events follow embedded record order. Earlier steps may be missing.');
  return { nodes, edges, journey, mapPin, summaryNotes };
}
