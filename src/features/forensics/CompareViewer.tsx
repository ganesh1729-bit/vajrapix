import { useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ViewerHost } from '../../components/layout/caseState';
import type { DiffOutput } from '../../core/forensics/imageDiff';

function useBlob(blob:Blob){
  const [src,set]=useState<string>();
  useEffect(()=>{
    const url=URL.createObjectURL(blob);
    set(url);
    return ()=>URL.revokeObjectURL(url);
  },[blob]);
  return src;
}

export type Mode='Split wipe'|'Pixel diff heatmap'|'Flicker'|'3D stack';
interface Props {
  output:DiffOutput; source:string; mode:Mode; gain:number; opacity:number; blink:boolean;
}
export function CompareViewer({output,source,mode,gain,opacity,blink}:Props){
  const host=useContext(ViewerHost);
  const aligned=useBlob(output.aligned), heat=useBlob(output.heat);
  const [split,wipe]=useState(50);
  const [alternate,flip]=useState(false);
  const [zoom,scale]=useState(1);
  const {width,height,bounds,hotspot}=output.metrics;
  const stack=mode==='3D stack', flicker=mode==='Flicker';
  useEffect(()=>{
    if(!blink || !flicker) return;
    const timer=setInterval(()=>flip(v=>!v),400);
    return ()=>clearInterval(timer);
  },[blink,flicker]);
  if(!host) return null;
  const layer='absolute inset-0 size-full select-none bg-surface-2';
  const transform=(n:number)=>stack?'translateY('+n*29+'%) perspective(1200px) rotateX(56deg) scale(.72)':undefined;
  return createPortal(<section className="overflow-hidden rounded-panel border border-border-subtle bg-surface-1">
    <header className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
      <strong>{mode} · {stack?'A / Δ / B':flicker && blink?alternate?'B':'A':'A ↔ B'}</strong>
      <div className="flex gap-3 font-mono">
        <button onClick={()=>scale(Math.max(1,zoom/2))} aria-label="Zoom out">−</button>
        <button onClick={()=>scale(1)}>Fit · {zoom}×</button>
        <button onClick={()=>scale(Math.min(8,zoom*2))} aria-label="Zoom in">+</button>
      </div>
    </header>
    <div className="specimen grid h-[64vh] grid-cols-[100%] overflow-auto">
      <div className="relative m-auto shrink-0" style={{width:'min('+zoom*100+'%, '+64*zoom*width/height+'vh)',aspectRatio:width/height}}>
        {mode!=='Pixel diff heatmap' && <img className={layer} src={source} alt="Image A" draggable={false} style={{transform:transform(-1)}}/>}
        {(stack||mode==='Pixel diff heatmap') && <>
          <img src={heat} alt="Amplified RGB difference" className={layer} style={{filter:'brightness('+gain+')',transform:transform(0)}}/>
          {!stack && <svg className="absolute inset-0 size-full" viewBox={'0 0 '+width+' '+height}>
            {[bounds,hotspot].map((box,i)=>box && <rect key={i} {...box} vectorEffect="non-scaling-stroke"
              fill="none" stroke={i?'#fde047':'#22d3ee'} strokeWidth="2" />)}
          </svg>}
        </>}
        {mode!=='Pixel diff heatmap' && <img src={aligned} alt="Aligned image B" className={layer} draggable={false}
          style={{transform:transform(1),clipPath:mode==='Split wipe'?'inset(0 0 0 '+split+'%)':undefined,
            opacity:flicker?(blink?Number(alternate):opacity/100):1}}/>}
        {mode==='Split wipe' && <>
          <div className="absolute inset-y-0 border-l-2 border-white shadow" style={{left:split+'%'}}>
            <span className="absolute top-1/2 -translate-x-1/2 rounded-full bg-accent px-2 text-accent-ink">↔</span>
          </div>
          <input type="range" min={0} max={100} value={split} aria-label="Split wipe position"
            className="absolute inset-0 size-full cursor-ew-resize touch-none opacity-0 focus-visible:opacity-80"
            onChange={e=>wipe(+e.target.value)}/>
        </>}
      </div>
    </div>
    <footer className="p-3 text-center font-mono text-xs">{mode==='Split wipe'?'A · '+split+'% | B · '+(100-split)+'% — drag or use arrow keys':
      mode==='Pixel diff heatmap'?'Cyan · all changes / Yellow · highest error tile':stack?'Top to bottom · A / heatmap / B':'B opacity · '+(blink?'blinking':opacity+'%')}</footer>
  </section>,host);
}
