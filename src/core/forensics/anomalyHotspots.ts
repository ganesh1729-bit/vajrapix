import type { RawPixelBuffer } from '../../types/image';

export interface Box { x:number; y:number; w:number; h:number }
export interface Region extends Box {
  id:string; score:number; metric:string; label:string; explanation:string;
}

export function luminance({data}:RawPixelBuffer) {
  return Float32Array.from({length:data.length/4},(_,p)=>
    .299*data[4*p]!+.587*data[4*p+1]!+.114*data[4*p+2]!);
}

export function residualMaps(source:RawPixelBuffer) {
  const {width,height}=source, gray=luminance(source);
  const noise=new Uint8ClampedArray(source.data.length), gradient=noise.slice();
  for(let p=0;p<gray.length;p++){
    const c=gray[p]!, left=p%width ? gray[p-1]! : c, right=(p+1)%width ? gray[p+1]! : c;
    const up=gray[p-width]??c, down=gray[p+width]??c;
    noise.fill(Math.abs(c-(left+right+up+down)/4),4*p,4*p+3);
    gradient.fill(Math.hypot(right-left,down-up)/2,4*p,4*p+3);
    noise[4*p+3]=gradient[4*p+3]=255;
  }
  return {noise:{width,height,data:noise},gradient:{width,height,data:gradient}};
}

interface Block extends Box { value:number; valid:boolean }
export function blockStats(source:RawPixelBuffer,map:RawPixelBuffer, rms=false):Block[] {
  const {width,height}=source, gray=luminance(source);
  const size=Math.max(8,Math.ceil(Math.max(width,height)/24));
  const blocks:Block[]=[];
  for(let y=0;y<height;y+=size) for(let x=0;x<width;x+=size){
    const w=Math.min(size,width-x), h=Math.min(size,height-y);
    let sum=0, count=0;
    for(let j=y;j<y+h;j++) for(let i=x;i<x+w;i++){
      const p=j*width+i,c=gray[p]!;
      if ((i && Math.abs(c-gray[p-1]!)>50) || (j && Math.abs(c-gray[p-width]!)>50)) continue;
      const v=(map.data[4*p]!+map.data[4*p+1]!+map.data[4*p+2]!)/3;
      sum+=rms?v*v:v;
      count++;
    }
    const mean=sum/Math.max(count,1);
    blocks.push({x:x/width,y:y/height,w:w/width,h:h/height,
      value:rms?Math.sqrt(mean):mean, valid:count>=size*size*.35});
  }
  return blocks;
}

export function hotspots(blocks:Block[],metric:string):Region[] {
  const usable=blocks.filter(b=>b.valid);
  if(usable.length<9) return [];
  const mean=usable.reduce((s,b)=>s+b.value,0)/usable.length;
  const sigma=Math.sqrt(usable.reduce((s,b)=>s+(b.value-mean)**2,0)/usable.length);
  return usable.map(({x,y,w,h,value},i)=>{
    const z=(value-mean)/Math.max(.5,sigma);
    return {x,y,w,h,id:metric+i,metric,label:metric+' '+(i+1),score:Math.abs(z),
      explanation: Math.abs(z).toFixed(1)+' SD '+(z<0?'below':'above')+' mean residual. Texture and sharpening can also cause this.'};
  }).filter(b=>b.score>=2.8).sort((a,b)=>b.score-a.score).slice(0,5);
}
