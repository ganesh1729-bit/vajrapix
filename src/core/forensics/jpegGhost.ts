import type { RawPixelBuffer } from '../../types/image';
import { blockStats, hotspots } from './anomalyHotspots';

export function* segments(bytes: Uint8Array) {
  if (bytes[0] !== 255 || bytes[1] !== 216) return;
  let p = 2;
  while (bytes[p] === 255) {
    while (bytes[p] === 255) p++;
    const marker = bytes[p++];
    if (!marker || marker === 218 || marker === 217) return;
    if (marker === 1 || (marker >= 208 && marker <= 216)) continue;
    const size = bytes[p]! * 256 + bytes[p + 1]!;
    if (!(size >= 2 && p + size <= bytes.length)) return;
    yield { marker, body: bytes.subarray(p + 2, p + size) };
    p += size;
  }
}

// IJG luminance reference in JPEG zigzag order.
const base = [
  16,11,12,14,12,10,16,14,13,14,18,17,16,19,24,40,
  26,24,22,22,24,49,35,37,29,40,58,51,61,60,57,51,
  56,55,64,72,92,78,64,68,87,69,55,56,80,109,81,87,
  95,98,103,104,103,62,77,113,121,112,100,120,92,101,103,99,
];

export function readDqt(bytes: Uint8Array) {
  const tables = new Map<number, number[]>();
  let changed = false;
  for (const {marker, body} of segments(bytes)) {
    if (marker !== 219) continue;
    let i = 0;
    while (i < body.length) {
      const spec = body[i++]!, id = spec & 15, wide = spec >> 4;
      if (wide > 1 || id > 3 || i + 64 * (1 + wide) > body.length) break;
      const values = Array.from({length:64}, () =>
        wide ? body[i++]! * 256 + body[i++]! : body[i++]!);
      if (values.includes(0)) continue;
      const prior = tables.get(id);
      if (prior && prior.some((v,j) => v !== values[j])) changed = true;
      tables.set(id, values);
    }
  }
  let quality: number | null = null, best = Infinity;
  const luma = tables.get(0);
  if (luma) for (let q = 1; q <= 100; q++) {
    const scale = q < 50 ? Math.floor(5000/q) : 200 - 2*q;
    const error = base.reduce((sum,v,i) => sum + Math.abs(luma[i]! -
      Math.max(1,Math.min(255, Math.floor((v*scale+50)/100)))),0);
    if (error < best) { best = error; quality = q; }
  }
  return { count: tables.size, changed, quality: best <= 128 ? quality : null };
}

export const qualities = [55,65,75,85,92,96];
export function ghostSweep(source: RawPixelBuffer, maps: RawPixelBuffer[]) {
  const blocks = maps.map(map => blockStats(source,map));
  const curve = maps.map(({data},i) => {
    let sum = 0;
    for(let j=0;j<data.length;j+=4) sum += data[j]! + data[j+1]! + data[j+2]!;
    const mean = sum / (data.length * 0.75);
    const scores = blocks[i]!.filter(b=>b.valid).map(b => b.value);
    if (!scores.length) scores.push(0);
    const avg = scores.reduce((a,b)=>a+b,0)/scores.length;
    const contrast = Math.sqrt(scores.reduce((a,b)=>a+(b-avg)**2,0)/scores.length)/(avg+1);
    return {quality:qualities[i]!,mean,contrast,regions:hotspots(blocks[i]!,'Ghost')};
  });
  const best = curve.reduce((a,b)=>a.contrast >= b.contrast ? a : b);
  const minimum = blocks[0]!.map((box,i) => {
    const errors = blocks.map(row=>row[i]!.value);
    const low = Math.min(...errors);
    const tied = errors.filter(error=>error-low<0.1).length>1;
    return {...box, quality: !box.valid || tied ? 0 : qualities[errors.indexOf(low)]!};
  });
  const dips=curve.filter(({mean},i)=>i>0 && i+1<curve.length &&
    mean+.1<Math.min(curve[i-1]!.mean,curve[i+1]!.mean)).map(v=>v.quality);
  return {curve,best,minimum,dips};
}
