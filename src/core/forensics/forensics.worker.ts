import { applyEla, whiteMatte } from './ela';
import { triage } from './triage';
import type { RawPixelBuffer } from '../../types/image';

async function decode(blob:Blob):Promise<RawPixelBuffer>{
  const bitmap=await createImageBitmap(blob,{imageOrientation:'from-image'});
  try {
    const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
    const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=new OffscreenCanvas(width,height).getContext('2d');
    if(!ctx) throw new Error('Local canvas unavailable.');
    ctx.drawImage(bitmap,0,0,width,height);
    return whiteMatte({width,height,data:ctx.getImageData(0,0,width,height).data});
  } finally { bitmap.close(); }
}

async function render({data,width,height}:RawPixelBuffer,gain:number){
  const canvas=new OffscreenCanvas(width,height);
  const ctx=canvas.getContext('2d')!;
  const frame=ctx.createImageData(width,height);
  for(let i=0;i<data.length;i++) frame.data[i]=data[i]!*gain;
  ctx.putImageData(frame,0,0);
  return canvas.convertToBlob();
}

self.onmessage=async ({data}:MessageEvent<Blob|ArrayBuffer>)=>{
  try{
    const blob=data instanceof Blob?data:new Blob([data]);
    const source=await decode(blob);
    const bytes=new Uint8Array(data instanceof Blob?await data.arrayBuffer():data);
    const {report,noise,gradient,ela,maps}=await triage(bytes,source,decode,
      q=>applyEla(source,q/100,1),progress=>self.postMessage({progress}));
    const images:Record<string,Blob>={
      noise:await render(noise,8),gradient:await render(gradient,3),ela:await render(ela,report.gain),
    };
    if(report.ghost){
      for(const [i,map] of maps.entries()) images['ghost'+i]=await render(map,12);
      const {width,height}=source;
      const canvas=new OffscreenCanvas(width,height);
      const ctx=canvas.getContext('2d')!;
      for(const {x,y,w,h,quality} of report.ghost.minimum){
        ctx.fillStyle=quality?'hsl('+((quality-55)*6)+' 80% 55%)':'#555';
        ctx.fillRect(Math.round(x*width),Math.round(y*height),Math.round(w*width),Math.round(h*height));
      }
      images.minimum=await canvas.convertToBlob();
    }
    self.postMessage({report,images});
  }catch(error){
    self.postMessage({error:error instanceof Error?error.message:'Unable to scan this image locally.'});
  }
};
