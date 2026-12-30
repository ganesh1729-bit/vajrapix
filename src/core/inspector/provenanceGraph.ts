import type { InspectResult } from '../../types/metadata';
import type {
  AiDetectionResult, GraphNodeKind, ProvenanceGraphNode, ProvenanceGraphReport,
} from '../../types/v3';
import { analyzeOpticalMetadata } from '../forensics/opticalAnalysis';
import { buildFileJourney, recordedDevice } from './fileJourney';
import { buildOfflineMapPin } from './worldMapData';

// Start on an ellipse, then balance the hub springs against pairwise repulsion.
function settle(nodes: ProvenanceGraphNode[]) {
  const ring = nodes.slice(1);
  const radius = 154 + 16 * (ring.length - 5);
  ring.forEach((node, i) => {
    const angle = i * 2 * Math.PI / ring.length - Math.PI / 2;
    node.x = radius * Math.cos(angle);
    node.y = radius * Math.sin(angle);
  });
  for (let step = 0; step < 48; step++) {
    for (const node of ring) {
      const spring = (radius / Math.hypot(node.x, node.y) - 1) * .16;
      let dx = spring * node.x, dy = spring * node.y;
      for (const other of ring) {
        if (other === node) continue;
        const x = node.x - other.x, y = node.y - other.y;
        const force = 32000 / Math.max(1, Math.hypot(x / 1.25, y)) ** 3;
        dx += x * force;
        dy += y * force;
      }
      node.x += dx;
      node.y += dy;
    }
  }
  for (const node of ring) node.x *= 1.35;
}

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
    const values = details.filter(Boolean);
    if (!values.length) return;
    nodes.push({
      id: kind, kind, label, sublabel: values[0]!.slice(0, 36), details: values,
      x: 0, y: 0, severity, confidence: inferred ? 'inferred' : 'verified',
    });
    if (kind !== 'image') connect(kind, label, inferred);
  }

  const current = journey.at(-1)!;
  add('image', 'Image Hub', [...new Set([result.filename, ...current.evidence, current.medium])]);
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const signature = String.fromCharCode(...bytes.subarray(0, 6));
  const gif = signature === 'GIF89a' || signature === 'GIF87a';
  const jpeg = evidence.jpeg;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dimension = (axis: number) => {
    if (gif && length >= 10) return view.getUint16(6 + axis * 2, true);
    if (metadata.format === 'png' && length >= 24) return view.getUint32(16 + axis * 4);
    return 0;
  };
  const length = bytes.byteLength;
  const width = result.stats?.width || result.dimensions?.width || dimension(0);
  const height = result.stats?.height || result.dimensions?.height || dimension(1);
  const size = length >= 1000 ? (length / 1000).toFixed(1) + ' KB' : length + ' B';
  add('format', 'Format & Container', [gif ? signature : current.medium, jpeg?.frame ?? '']);
  add('dimensions', 'Dimensions & Size', [width && height ? `${width}×${height} · ${size}` : size, length + ' bytes']);
  add('encoding', 'Encoding / Compression', [
    gif ? 'LZW compression' : metadata.format === 'png' ? 'Lossless DEFLATE' : '',
    jpeg?.subsampling ?? '', current.medium,
    width && height ? (8 * length / (width * height)).toFixed(2) + ' bits/pixel including headers' : '',
    jpeg?.standard === false ? 'Custom quantization tables' : '', evidence.colorProfile ?? '',
    jpeg?.quality ? 'Estimated quality ' + jpeg.quality : '',
  ]);
  if (jpeg?.quality) connect('encoding', 'Estimated quality', true);
  const count = metadata.totalTagCount;
  const limited = risk.findings.some(f => f.id === 'limited');
  add('metadata', 'Metadata Surface', [count ? count + (count === 1 ? ' parsed field' : ' parsed fields') : 'No metadata fields detected',
    limited ? 'Limited inspection for this format' : '']);
  const findings = risk.findings.filter(f => f.id !== 'limited');
  add('leak', 'Privacy Risk', [
    findings.length ? findings.length + ' privacy findings' : limited ? 'Limited inspection' : 'No privacy findings detected',
    ...risk.findings.map(f => f.title + ' · ' + f.detail),
  ], false, risk.level === 'high' ? 'high' : risk.findings.length ? 'warn' : 'info');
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
  if (mapPin) add('location', 'GPS Location', [mapPin.label, mapPin.regionHint ?? '', mapPin.accuracyNote], false, 'high');

  const dates = journey.flatMap(hop => hop.timestamp ? [hop.timestamp + ' · ' + hop.title] : []);
  if (metadata.dateTaken && !journey.some(h => h.timestamp === metadata.dateTaken))
    dates.push(metadata.dateTaken + ' · File timestamp');
  const zone = evidence.timezone;
  add('timeline', 'Timeline', [...dates, zone ? 'Inferred offset · ' + zone : ''], !dates.length);
  if (zone && dates.length) connect('timeline', 'Estimated offset', true);


  const records = journey.filter(h => h.stage === 'edit').map(h => [h.medium, h.title, h.actor].join(' · '));
  if (metadata.software) records.push('Software · ' + metadata.software);
  records.push(...evidence.aiMarkers);
  const inferred = journey.find(h => h.confidence === 'inferred');
  add('platform', 'Platform / Re-encode', [
    ...(inferred ? ['Possible processing · ' + inferred.actor, ...inferred.evidence] : []), ...records,
  ], !!inferred);
  if (inferred && records.length) connect('platform', 'Embedded records', false);
  if (inferred?.stage === 'share-inferred' && !journey.some(h => h.stage === 'capture'))
    summaryNotes.push('Sharing may have removed earlier metadata. The original device and route are unknown.');

  if (ai) add('ai', 'Local AI Check', [
    ai.verdict, ai.modelId, Math.round(ai.aiProbability * 100) + '% model estimate', ...ai.caveats,
  ], true);
  if (edges.some(edge => edge.style === 'dashed'))
    summaryNotes.push('Dashed links show estimates. They cannot confirm an app, time zone or origin.');
  if (journey.some(h => h.stage === 'edit'))
    summaryNotes.push('Events follow embedded record order. Earlier steps may be missing.');
  settle(nodes);
  return { nodes, edges, journey, mapPin, summaryNotes };
}
