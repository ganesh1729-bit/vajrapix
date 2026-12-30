import { useEffect, useRef, useState } from 'react';
import type { Box, Region } from '../../core/forensics/anomalyHotspots';
import type { Pair } from '../../core/forensics/cloneDetector';

interface Props {
  url:string;
  regions:Region[];
  pairs:Pair[];
  focus?:Box;
}
const center=(b:Box)=>({x:b.x+b.w/2,y:b.y+b.h/2});
const clamp=(v:number,max:number)=>Math.max(0,Math.min(max-1,Math.floor(v)));
const colors=['#ffb300','#22d3ee','#f472b6','#a3e635','#c4b5fd'];

export function ForensicLoupe({url,regions,pairs,focus}:Props){
  const frame=useRef<HTMLDivElement>(null);
  const img=useRef<HTMLImageElement>(null);
  const lens=useRef<HTMLCanvasElement>(null);
  const [size,resize]=useState({w:0,h:0});
  const [width,setWidth]=useState(0);
  const [zoom,setZoom]=useState(0);
  const [overlay,show]=useState(true);
  const [power,magnify]=useState(4);
  const [locked,lock]=useState(false);
  const [point,move]=useState({x:0,y:0});
  const [rgb,read]=useState('');
  const {w,h}=size;
  const scale=zoom || Math.min(width/w,320/h) || 1;
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWidth(entry!.contentRect.width));
    observer.observe(frame.current!);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(!w || !h) return;
    const {x,y}=focus?center(focus):{x:.5,y:.5};
    move({x:clamp(x*w,w),y:clamp(y*h,h)});
    lock(!!focus);
    if(focus){show(true);magnify(p=>p||4);}
  },[focus,w,h,url]);
  useEffect(()=>{
    if(!locked || !frame.current || !img.current) return;
    const node=frame.current;
    node.scrollLeft=point.x*scale-node.clientWidth/2;
    node.scrollTop=point.y*scale-node.clientHeight/2;
  },[locked,point,scale]);
  useEffect(()=>{
    const ctx=lens.current?.getContext('2d',{willReadFrequently:true});
    const image=img.current;
    if(!ctx || !image?.naturalWidth || !power) return;
    ctx.imageSmoothingEnabled=false;
    ctx.clearRect(0,0,112,112);
    const extent=112/power;
    ctx.drawImage(image,point.x+.5-extent/2,point.y+.5-extent/2,extent,extent,0,0,112,112);
    const [r=0,g=0,b=0]=ctx.getImageData(56,56,1,1).data;
    read('RGB '+[r,g,b].join(', ')+' · Y '+Math.round(.299*r+.587*g+.114*b));
    ctx.strokeStyle='#fff';ctx.shadowColor='#000';ctx.shadowBlur=2;
    ctx.strokeRect(55-power/2,55-power/2,power+2,power+2);
  },[point,power,w,h,url]);
  const boxes=pairs.length?pairs.flatMap(p=>[p.sourceBox,p.targetBox]):regions;
  const sample=(clientX:number,clientY:number)=>{
    const rect=img.current!.getBoundingClientRect();
    move({x:clamp((clientX-rect.left)*w/rect.width,w),y:clamp((clientY-rect.top)*h/rect.height,h)});
  };
  return <div className="space-y-2 text-xs">
    <div className="flex flex-wrap items-center gap-3">
      <label><input type="checkbox" checked={overlay} onChange={()=>show(!overlay)}/> Regions Overlay</label>
      <label>Magnifier Loupe <select className="bg-surface-2" value={power} onChange={e=>magnify(+e.target.value)}>
        {[0,2,4,8].map(v=><option key={v} value={v}>{v?v+'×':'Off'}</option>)}
      </select></label>
      <select aria-label="Image zoom" className="bg-surface-2" value={zoom} onChange={e=>setZoom(+e.target.value)}>
        <option value={0}>Fit</option><option value={1}>1:1</option><option value={2}>200%</option><option value={4}>400%</option>
      </select>
    </div>
    <div className="relative overflow-hidden rounded-control bg-black">
      <div ref={frame} className="max-h-80 overflow-auto" tabIndex={0} aria-label="Inspect image pixels"
        onKeyDown={e=>{
          const delta:Record<string,number[]>={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
          const d=delta[e.key];
          if(!d || !power) return;
          e.preventDefault();lock(true);
          move({x:clamp(point.x+d[0]!,w),y:clamp(point.y+d[1]!,h)});
        }}>
        <div className="relative mx-auto cursor-crosshair" style={{width:w?w*scale:'100%',height:h?h*scale:'auto'}}
          onPointerMove={e=>{if(power && !locked && e.pointerType!=='touch') sample(e.clientX,e.clientY);}}
          onClick={e=>{
            if(!power) return;
            frame.current?.focus({preventScroll:true});
            sample(e.clientX,e.clientY);lock(!locked);
          }}>
          <img ref={img} alt="Active forensic layer" src={url} draggable={false}
            className="block w-full max-w-none" style={{imageRendering:scale>=1?'pixelated':'auto'}}
            onLoad={e=>resize({w:e.currentTarget.naturalWidth,h:e.currentTarget.naturalHeight})}/>
          {overlay && <svg className="pointer-events-none absolute inset-0 h-full w-full">
            {pairs.map(({sourceBox:a,targetBox:b},i)=><line key={i} stroke={colors[i]} strokeWidth={2}
              x1={center(a).x*100+'%'} y1={center(a).y*100+'%'} x2={center(b).x*100+'%'} y2={center(b).y*100+'%'}/>)}
            {boxes.map((b,i)=>{
              const n=pairs.length?Math.floor(i/2):i;
              return <g key={i}>
                <rect x={b.x*100+'%'} y={b.y*100+'%'} width={b.w*100+'%'} height={b.h*100+'%'}
                  fill="none" stroke={colors[n]} strokeWidth={focus?.x===b.x && focus?.y===b.y?3:1.5}/>
                <text x={b.x*100+'%'} y={b.y*100+'%'} dy={12} fill={colors[n]} stroke="black"
                  strokeWidth={3} paintOrder="stroke">{n+1}{pairs.length?(i%2?'B':'A'):''}</text>
              </g>;
            })}
          </svg>}
          {!!power && <span className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border border-white ring-1 ring-black"
            style={{left:(point.x+.5)*scale,top:(point.y+.5)*scale}}/>}
        </div>
      </div>
      {!!power && <canvas ref={lens} width={112} height={112}
        className={'pointer-events-none absolute top-1 max-h-[45%] w-auto rounded-full border border-white bg-black '+(point.x<w/2?'right-1':'left-1')}/>}
    </div>
    {!!power && <div className="space-y-1">
      <p className="font-mono">({point.x}, {point.y}) · {rgb} · {w} × {h}</p>
      <p className="text-ink-secondary">{locked?'Locked · Tap to unlock':'Hover to inspect · Tap to lock'} · Arrow keys move one layer pixel.</p>
    </div>}
  </div>;
}
