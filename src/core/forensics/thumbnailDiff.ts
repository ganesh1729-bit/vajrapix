import type { RawPixelBuffer } from '../../types/image';
import { segments } from './jpegGhost';

function ifdThumbnail(tiff: Uint8Array) {
  const view = new DataView(tiff.buffer,tiff.byteOffset,tiff.length);
  const le = tiff[0] === 73;
  if (tiff.length < 8 || (!le && tiff[0] !== 77) || tiff[1] !== tiff[0]) return;
  const short = (p:number) => view.getUint16(p,le);
  const long = (p:number) => view.getUint32(p,le);
  if (short(2) !== 42) return;
  const first = long(4);
  if (first < 8 || first+2 > tiff.length) return;
  const link = first+2+12*short(first);
  if (link+4 > tiff.length) return;
  const second = long(link);
  if (second < 8 || second+2 > tiff.length) return;
  const end = second+2+12*short(second);
  if (end+4 > tiff.length) return;
  let offset = 0, length = 0;
  for (let p=second+2;p<end;p+=12) {
    if (short(p+2)!==4 || long(p+4)!==1) continue;
    if (short(p)===513) offset=long(p+8);
    if (short(p)===514) length=long(p+8);
  }
  if (offset<8 || length<4 || offset+length>tiff.length) return;
  const jpeg = tiff.slice(offset,offset+length);
  if (jpeg[0]===255 && jpeg[1]===216 && jpeg[length-2]===255 && jpeg[length-1]===217)
    return new Blob([jpeg],{type:'image/jpeg'});
}

export function thumbnailBlob(bytes: Uint8Array) {
  for (const {marker,body} of segments(bytes)) {
    if (marker!==225 || ![69,120,105,102,0,0].every((v,i)=>body[i]===v)) continue;
    const blob = ifdThumbnail(body.subarray(6));
    if (blob) return blob;
  }
}

function signature({width,height,data}:RawPixelBuffer) {
  const sums = new Float64Array(64), counts = new Uint32Array(64);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++){
    const i=4*(y*width+x), j=Math.floor(y*8/height)*8+Math.floor(x*8/width);
    sums[j] = sums[j]! + .299*data[i]! + .587*data[i+1]! + .114*data[i+2]!;
    counts[j] = counts[j]!+1;
  }
  const grid=sums.map((v,i)=>v/Math.max(1,counts[i]!));
  const mean=grid.reduce((s,v)=>s+v,0)/64;
  return {grid,hash:grid.map(v=>Number(v>mean+2)),aspect:width/height};
}

export function compareThumbnail(main:RawPixelBuffer, preview:RawPixelBuffer) {
  const a=signature(main), b=signature(preview);
  const aspect=Math.abs(a.aspect-b.aspect)/Math.max(a.aspect,b.aspect);
  const difference=a.grid.reduce((s,v,i)=>s+Math.abs(v-b.grid[i]!),0)/(64*255);
  const distance=a.hash.reduce((s,v,i)=>s+Number(v!==b.hash[i]),0);
  const mismatch=aspect>.12 || difference>.18 || (distance>=17 && difference>.07);
  return {aspect,difference,distance,mismatch};
}
