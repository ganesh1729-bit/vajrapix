import { describe, expect, it } from 'vitest';
import { detectClones } from '../src/core/forensics/cloneDetector';
import { blockStats, hotspots, residualMaps } from '../src/core/forensics/anomalyHotspots';
import { compareThumbnail, thumbnailBlob } from '../src/core/forensics/thumbnailDiff';
import { ghostSweep, readDqt } from '../src/core/forensics/jpegGhost';
import { triage } from '../src/core/forensics/triage';
import { jpegDifference } from '../src/core/forensics/ela';

function image(value:(x:number,y:number)=>number,width=128,height=128){
  const data=new Uint8ClampedArray(width*height*4);
  for(let p=0;p<width*height;p++){
    data.fill(value(p%width,Math.floor(p/width)),4*p,4*p+3);
    data[4*p+3]=255;
  }
  return {width,height,data};
}
function random(){
  let seed=301;
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
}

describe('Overlapping textured blocks',()=>{
  it('recovers a non-grid shift and exact patch bounds',()=>{
    const src=image(()=>rng()*255);
    for(let y=0;y<28;y++){
      const a=(128*(10+y)+63)*4;
      src.data.copyWithin((128*(73+y)+15)*4,a,a+32*4);
    }
    const [pair]=detectClones(src);
    expect(pair?.sourceBox).toEqual({x:63/128,y:10/128,w:32/128,h:28/128});
    expect(pair?.targetBox).toEqual({x:15/128,y:73/128,w:32/128,h:28/128});
    expect(pair?.matchCount).toBe(21*17);
  });
  const rng=random();
  it('rejects flat, gradient and independent noise',()=>{
    for(const src of [image(()=>255),image((x,y)=>x+y),image(()=>rng()*255)])
      expect(detectClones(src)).toEqual([]);
  });
});

const segment=(id:number,data:number[])=>[255,id,(data.length+2)>>8,(data.length+2)&255,...data];
// Baseline grayscale JPEG, one 8x8 block, DC category 0 or 10 and AC end-of-block.
function jpeg(light=false){
  const counts=[1,...Array(15).fill(0)];
  return [255,216,...segment(219,[0,...Array(64).fill(1)]),
    ...segment(192,[8,0,8,0,8,1,1,17,0]),
    ...segment(196,[0,...counts,light?10:0,16,...counts,0]),
    ...segment(218,[1,1,0,0,63,0]),...(light?[127,15]:[63]),255,217];
}
function withPreview(preview:number[],le=true){
  const data=new DataView(new ArrayBuffer(44));
  const u16=(p:number,n:number)=>data.setUint16(p,n,le);
  const u32=(p:number,n:number)=>data.setUint32(p,n,le);
  u16(0,le?0x4949:0x4d4d);u16(2,42);u32(4,8);u32(10,14);u16(14,2);
  for(const p of [16,28]){
    u16(p,p===16?513:514);u16(p+2,4);u32(p+4,1);u32(p+8,p===16?44:preview.length);
  }
  const app=segment(225,[69,120,105,102,0,0,...new Uint8Array(data.buffer),...preview]);
  return new Uint8Array([255,216,...app,...jpeg().slice(2)]);
}
const solid=image(()=>128,8,8);
const zero=async()=>image(()=>0,8,8);
describe('APP1 and JPEG tables',()=>{
  it.each([true,false])('extracts and compares previews, little endian %s',async le=>{
    for(const light of [false,true]){
      const bytes=withPreview(jpeg(light),le);
      const {report}=await triage(bytes,solid,async blob=>{
        expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual(jpeg(light));
        return image(()=>light?255:128,8,8);
      },zero);
      expect(report.findings[0]?.severity).toBe(light?'anomaly':'clean');
      expect(report.ghost?.quality).toBe(100);
      expect(report.ghost?.curve).toHaveLength(6);
    }
  });
  it('measures aspect and spatial hash independently',()=>{
    expect(compareThumbnail(solid,image(()=>128,16,8)).mismatch).toBe(true);
    const result=compareThumbnail(image(x=>x*2),image(x=>255-x*2));
    expect(result.distance).toBeGreaterThan(50);
    expect(result.mismatch).toBe(true);
  });
  it('bounds every IFD read and handles decode failure',async()=>{
    const bytes=withPreview(jpeg());
    for(let n=0;n<56+jpeg().length;n++) expect(thumbnailBlob(bytes.slice(0,n))).toBeUndefined();
    for(const p of [4,8,10,14,24,36]){
      const corrupt=bytes.slice();
      corrupt.fill(255,p+12,p+16);
      expect(thumbnailBlob(corrupt)).toBeUndefined();
    }
    const {report}=await triage(bytes,solid,async()=>{throw Error('bad preview');},zero);
    expect(report.findings[0]?.severity).toBe('not_applicable');
    expect(readDqt(new Uint8Array([255,216,...segment(219,[0,1])])).count).toBe(0);
  });
  it('detects changed tables and reads 16-bit DQT entries',()=>{
    const table=segment(219,[16,...Array(64).fill([0,2]).flat()]);
    expect(readDqt(new Uint8Array([255,216,...table,...jpeg().slice(2)])).changed).toBe(true);
  });
});

describe('Local residuals',()=>{
  const patch=(x:number,y:number)=>x>=40 && x<64 && y>=80 && y<104;
  it.each([true,false])('finds injected noise or smoothing, noisy patch %s',noisy=>{
    const rng=random();
    const src=image((x,y)=>128+(patch(x,y)===noisy?38:0)*(rng()-.5));
    const {noise}=residualMaps(src);
    const regions=hotspots(blockStats(src,noise,true),'Noise');
    expect(regions.length).toBeLessThanOrEqual(5);
    expect(regions.some(r=>patch(r.x*128,r.y*128))).toBe(true);
  });
  it('localizes known recompression differences and selects the strongest sweep contrast',()=>{
    const src=image(()=>128);
    const delta=jpegDifference(src,image((x,y)=>patch(x,y)?143:128),1);
    const flat=image(()=>2);
    const {best,minimum,dips}=ghostSweep(src,[flat,flat,delta,flat,flat,flat]);
    expect(best.quality).toBe(75);
    expect(best.regions.some(r=>patch(r.x*128,r.y*128))).toBe(true);
    expect(dips).toEqual([75]);
    expect(minimum.find(b=>patch(b.x*128,b.y*128))?.quality).toBe(0);
    expect(minimum[0]?.quality).toBe(75);
    expect(hotspots(blockStats(src,delta),'ELA')).toHaveLength(5);
    expect(hotspots(blockStats(src,flat),'ELA')).toEqual([]);
  });
  it.each(['\x89PNG','GIF89a'])('skips JPEG checks for %s',async magic=>{
    const {report}=await triage(Uint8Array.from(magic,c=>c.charCodeAt(0)),solid,zero,zero);
    expect(report.ghost).toBeUndefined();
    expect(report.findings.filter(f=>f.severity==='not_applicable').map(f=>f.layer)).toEqual(['thumbnail','ghost']);
  });
});
