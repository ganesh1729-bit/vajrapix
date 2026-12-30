import type { RawPixelBuffer } from '../../types/image';
import { blockStats, hotspots, residualMaps, type Region } from './anomalyHotspots';
import { detectClones } from './cloneDetector';
import { compareThumbnail, thumbnailBlob } from './thumbnailDiff';
import { ghostSweep, qualities, readDqt } from './jpegGhost';

export type Layer='thumbnail'|'clone'|'ghost'|'noise'|'ela'|'gradient'|'minimum';
export interface Finding {
  layer:Layer;
  severity:'clean'|'inspect'|'anomaly'|'not_applicable';
  summary:string;
  regions:Region[];
}

export async function triage(bytes:Uint8Array, source:RawPixelBuffer,
  decode:(blob:Blob)=>Promise<RawPixelBuffer>,
  residual:(quality:number)=>Promise<RawPixelBuffer>,
  progress:(percent:number)=>void=()=>{}) {
  const start=performance.now();
  const findings:Finding[]=[];
  const jpeg=bytes[0]===255 && bytes[1]===216;
  const blob=jpeg?thumbnailBlob(bytes):undefined;
  let thumbnail;
  if(blob){
    try { thumbnail={blob,...compareThumbnail(source,await decode(blob))}; }
    catch { /* A malformed optional preview must not abort the scan. */ }
  }
  findings.push({layer:'thumbnail',regions:[],
    severity:thumbnail?(thumbnail.mismatch?'anomaly':'clean'):'not_applicable',
    summary:thumbnail?(thumbnail.mismatch?'Preview differs. Check cropping, rotation or edits.':'Embedded preview resembles the main image.'):
      jpeg?'No readable EXIF JPEG preview.':'Requires a JPEG with an EXIF preview.'});
  progress(15);
  const {noise,gradient}=residualMaps(source);
  const noiseRegions=hotspots(blockStats(source,noise,true),'Noise');
  const ela=await residual(90);
  const elaRegions=hotspots(blockStats(source,ela),'ELA');
  let sum=0;
  for(let i=0;i<ela.data.length;i+=4) sum+=ela.data[i]!;
  const gain=Math.max(1,Math.min(64,Math.round(48/Math.max(1,sum*4/ela.data.length))));
  progress(30);
  const maps:RawPixelBuffer[]=[];
  if(jpeg) for(const q of qualities){
    maps.push(await residual(q));
    progress(30+maps.length*8);
  }
  const ghost=jpeg?{...ghostSweep(source,maps),...readDqt(bytes)}:undefined;
  const regions=ghost?.best.regions??[];
  findings.push({layer:'ghost',regions,
    severity:ghost?(regions.length || ghost.changed || ghost.dips.length?'inspect':'clean'):'not_applicable',
    summary:ghost?ghost.count+' DQT tables · '+(ghost.quality?'estimated Q'+ghost.quality:'quality unknown')+
      (ghost.changed?' · table redefined':'')+(ghost.dips.length?' · error dip':'')+' · '+regions.length+' unusual blocks at Q'+ghost.best.quality:
      'No JPEG quantization tables in this format.'});
  for(const [layer,areas] of [['ela',elaRegions],['noise',noiseRegions]] as const){
    findings.push({layer,regions:areas,severity:areas.length?'inspect':'clean',
      summary:areas.length?areas.length+' residual outlier(s) at least 2.8 SD from average.':'No strong residual outliers at this scale.'});
  }
  progress(82);
  const pairs=detectClones(source);
  findings.push({layer:'clone',regions:[],severity:pairs.length?'inspect':'clean',
    summary:pairs.length?pairs.length+' repeated textured pair(s). Check for natural repetition.':'No consistent repeated textured clusters.'});
  const anomaly=findings.some(f=>f.severity==='anomaly');
  const status=anomaly && (pairs[0]?.matchCount??0)>=50?'Strong tampering indicators found':
    anomaly || findings.some(f=>f.severity==='inspect')?'Worth closer inspection':'No strong deterministic anomalies';
  return {report:{findings,thumbnail,ghost,pairs,gain,status,width:source.width,height:source.height,
    durationMs:Math.round(performance.now()-start)},noise,gradient,ela,maps};
}
export type ForensicTriageReport=Awaited<ReturnType<typeof triage>>['report'];
export type ScanResult={report:ForensicTriageReport; images:Record<string,Blob>};
