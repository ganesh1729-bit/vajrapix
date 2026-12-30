import { compareFiles, imageDiff, type Summary } from './imageDiff';

async function raster(blob:Blob,width?:number,height?:number) {
  const bitmap=await createImageBitmap(blob);
  try {
    const canvas=new OffscreenCanvas(width??bitmap.width,height??bitmap.height);
    const ctx=canvas.getContext('2d')!;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return {canvas,pixels:ctx.getImageData(0,0,canvas.width,canvas.height),
      originalWidth:bitmap.width,originalHeight:bitmap.height};
  } finally {bitmap.close();}
}

self.onmessage=async ({data}:MessageEvent<{a:Blob;b:Blob;first:Summary;second:Summary}>)=>{
  try {
    const a=await raster(data.a);
    const {width,height}=a.pixels;
    const b=await raster(data.b,width,height);
    const {metrics,data:map}=imageDiff(a.pixels,b.pixels);
    a.canvas.getContext('2d')!.putImageData(new ImageData(map,width,height),0,0);
    const [heat,aligned]=await Promise.all([a.canvas.convertToBlob(),b.canvas.convertToBlob()]);
    self.postMessage({heat,aligned,metrics:{...metrics,...compareFiles(data.first,data.second),
      originalWidth:b.originalWidth,originalHeight:b.originalHeight}});
  } catch {self.postMessage({error:'Could not align these images. Try smaller raster files.'});}
};
