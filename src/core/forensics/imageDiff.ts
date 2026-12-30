import type { RawPixelBuffer } from '../../types/image';
import type { InspectResult } from '../../types/metadata';

type Tags = Record<string, unknown>;
export function metadataDiff(a: Tags, b: Tags) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().flatMap(key => {
    const before = Object.hasOwn(a,key) ? JSON.stringify(a[key]) : undefined;
    const after = Object.hasOwn(b,key) ? JSON.stringify(b[key]) : undefined;
    return before === after ? [] : [{key,before,after,change:before === undefined ? 'added' : after === undefined ? 'removed' : 'changed'}];
  });
}

// Area-average luminance into a 9 by 8 grid before comparing adjacent cells.
function dHash({width,height,data}: RawPixelBuffer) {
  const cells = new Float64Array(72);
  for (let j=0;j<72;j++) {
    const x0 = j%9*width/9, y0 = Math.floor(j/9)*height/8;
    const x1 = Math.min(width,x0+width/9), y1 = Math.min(height,y0+height/8);
    let sum=0;
    for(let y=Math.floor(y0);y<y1;y++) for(let x=Math.floor(x0);x<x1;x++) {
      const i=(y*width+x)*4;
      sum+=(.299*data[i]!+.587*data[i+1]!+.114*data[i+2]!)*
        (Math.min(x1,x+1)-Math.max(x,x0))*(Math.min(y1,y+1)-Math.max(y,y0));
    }
    cells[j]=Math.round(sum*72/(width*height));
  }
  return Array.from({length:64},(_,i)=>{
    const j=i+Math.floor(i/8);
    return cells[j]!>cells[j+1]!;
  });
}

export function imageDiff(a:RawPixelBuffer,b:RawPixelBuffer) {
  const {width,height}=a;
  if(width!==b.width || height!==b.height || !width || !height) throw Error('Align images before comparing.');
  const data=new Uint8ClampedArray(width*height*4);
  let changed=0,error=0,left=width,top=height,right=-1,bottom=-1,peak=0;
  const tile=Math.max(1,Math.ceil(Math.max(width,height)/64)), cols=Math.ceil(width/tile);
  const energy=new Float64Array(cols*Math.ceil(height/tile));
  for(let y=0;y<height;y++) for(let x=0;x<width;x++){
    const i=(y*width+x)*4;
    const r=a.data[i]!-b.data[i]!,g=a.data[i+1]!-b.data[i+1]!,blue=a.data[i+2]!-b.data[i+2]!;
    const squared=r*r+g*g+blue*blue;
    data[i+3]=255;
    if(!squared) continue;
    error+=squared;
    changed++;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    const j=Math.floor(y/tile)*cols+Math.floor(x/tile);
    energy[j]=energy[j]!+squared;
    if(energy[j]!>energy[peak]!) peak=j;
    const delta=Math.max(Math.abs(r),Math.abs(g),Math.abs(blue));
    data[i]=delta*2;
    data[i+1]=delta*.7;
    data[i+2]=delta*.18;
  }
  const x=peak%cols*tile,y=Math.floor(peak/cols)*tile;
  const other=dHash(b);
  const distance=dHash(a).filter((bit,i)=>bit!==other[i]).length;
  return {data,metrics:{width,height,changed,changedPercent:100*changed/(width*height),
    psnr:error ? 10*Math.log10(255**2*3*width*height/error) : null,
    dHashDistance:distance,similarity:100*(1-distance/64),
    bounds:changed?{x:left,y:top,width:right-left+1,height:bottom-top+1}:null,
    hotspot:changed?{x,y,width:Math.min(tile,width-x),height:Math.min(tile,height-y)}:null}};
}

export type Summary=Pick<InspectResult,'filename'|'sha256'> & {
  format:string; size:number; tags:Tags; tables:unknown[];
};
export function compareFiles(a:Summary,b:Summary) {
  return {filename:b.filename,sha256:b.sha256,sizeDelta:b.size-a.size,formats:[a.format,b.format],
    tableCounts:[a.tables.length,b.tables.length],tablesChanged:JSON.stringify(a.tables)!==JSON.stringify(b.tables),
    metadata:metadataDiff(a.tags,b.tags)};
}
export type Comparison=ReturnType<typeof imageDiff>['metrics'] & ReturnType<typeof compareFiles> &
  {originalWidth:number;originalHeight:number};
export interface DiffOutput { metrics:Comparison; heat:Blob; aligned:Blob }
