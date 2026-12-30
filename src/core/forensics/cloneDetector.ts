import type { RawPixelBuffer } from '../../types/image';
import { luminance, type Box } from './anomalyHotspots';

export interface Pair {sourceBox:Box; targetBox:Box; matchCount:number; confidence:number}
const side=12;
export function detectClones(src:RawPixelBuffer):Pair[] {
  const {width:w,height:h}=src, gray=luminance(src);
  const buckets=new Map<number,number[]>(), shifts=new Map<number,Set<number>>();
  const offsets=[0,3,7,11].flatMap(y=>[0,3,7,11].map(x=>y*w+x));
  let budget=300000;
  for(let y=0;y<=h-side;y++) for(let x=0;x<=w-side;x++){
    const p=y*w+x;
    let key=0,energy=0;
    for(const k of offsets){
      const v=gray[p+k]!;
      key=31*key+(v>>5)|0;
      if(k%w!==11) energy+=Math.abs(v-gray[p+k+1]!);
      if(k<11*w) energy+=Math.abs(v-gray[p+k+w]!);
    }
    if(energy<220) continue;
    const bucket=buckets.get(key);
    if(!bucket){ buckets.set(key,[p]); continue; }
    // Suppress periodic textures and cap comparisons on adversarial inputs.
    if(bucket.length>=8 || budget<=0) continue;
    for(const q of bucket){
      const dx=x-q%w, dy=y-Math.floor(q/w);
      if(Math.max(Math.abs(dx),dy)<side*1.5) continue;
      budget--;
      let error=0;
      for(let j=0;j<side && error<side*side*4;j++) for(let i=0;i<side;i++)
        error+=Math.abs(gray[p+j*w+i]!-gray[q+j*w+i]!);
      if(error>=side*side*4) continue;
      const shift=dy*2*w+dx;
      const group=shifts.get(shift)??new Set<number>();
      group.add(q);
      shifts.set(shift,group);
    }
    bucket.push(p);
  }
  const pairs:Pair[]=[];
  for(const [shift,points] of shifts){
    if(points.size<9) continue;
    const dy=Math.round(shift/(2*w)), dx=shift-dy*2*w;
    // Flood-fill nearby votes so distant matches cannot inflate one box.
    for(const start of points){
      points.delete(start);
      const queue=[start];
      let x=start%w,y=Math.floor(start/w),right=x,bottom=y;
      for(const p of queue){
        const a=p%w,b=Math.floor(p/w);
        x=Math.min(a,x); y=Math.min(b,y); right=Math.max(right,a); bottom=Math.max(bottom,b);
        for(let j=-2;j<=2;j++) for(let i=-2;i<=2;i++){
          const next=p+j*w+i;
          if(a+i>=0 && a+i<w && points.delete(next)) queue.push(next);
        }
      }
      if(queue.length<9 || right-x<2 || bottom-y<2) continue;
      const box=(a:number,b:number)=>({x:a/w,y:b/h,w:(right-x+side)/w,h:(bottom-y+side)/h});
      pairs.push({sourceBox:box(x,y),targetBox:box(x+dx,y+dy),matchCount:queue.length,
        confidence:queue.length/(queue.length+16)});
    }
  }
  return pairs.sort((a,b)=>b.matchCount-a.matchCount).slice(0,5);
}
