import { useLanguage } from '../../i18n';
import { saveEvidence } from '../../components/layout/caseState';
import { useEffect, useState } from 'react';
import type { Layer, ScanResult } from '../../core/forensics/triage';
import type { Box } from '../../core/forensics/anomalyHotspots';
import { PanelCard } from '../../components/common/PanelCard';
import { ActionButton } from '../../components/common/ActionButton';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useForensicStage } from './ForensicStage';
import { FieldGuide } from './FieldGuide';

const titles={thumbnail:'EXIF preview',clone:'Clone Detector',noise:'Noise Residual',ela:'ELA',
  ghost:'JPEG Ghost',gradient:'Luminance Gradient',minimum:'Minimum error'};
const badge={anomaly:'bg-danger-soft text-danger',inspect:'bg-warning-soft text-warning',
  clean:'bg-accent-soft text-accent',not_applicable:'bg-surface-2 text-ink-secondary'};

function useScan(){
  const {originalBuffer,file}=useWorkspaceStore();
  const [attempt,retry]=useState(0);
  const [progress,update]=useState(0);
  const [error,fail]=useState('');
  const [result,finish]=useState<ScanResult>();
  useEffect(()=>{
    if(!originalBuffer) return;
    let worker:Worker | undefined;
    let live=true;
    finish(undefined);update(1);fail('');
    const stop=()=>{live=false;worker?.terminate();};
    const reject=(message:string)=>{if(live) fail(message);stop();};
    try{
      worker=new Worker(new URL('../../core/forensics/forensics.worker.ts',import.meta.url),{type:'module'});
      worker.onmessage=({data}:MessageEvent<ScanResult|{progress:number}|{error:string}>)=>{
        if(!live || useWorkspaceStore.getState().originalBuffer!==originalBuffer) return;
        if('progress' in data) update(data.progress);
        else if('error' in data) reject(data.error);
        else {saveEvidence(originalBuffer,{triage:data.report});finish(data);stop();}
      };
      worker.onerror=()=>reject('Scan unavailable. Try a smaller JPEG or PNG.');
      worker.postMessage(file??originalBuffer);
    }catch{reject('Unable to start local analysis. Check browser worker support.');}
    return stop;
  },[originalBuffer,file,attempt]);
  return {result,error,progress,rerun:()=>retry(n=>n+1)};
}

function Preview({blob}:{blob:Blob}){
  const [src,set]=useState<string>();
  useEffect(()=>{
    const url=URL.createObjectURL(blob);
    set(url);
    return ()=>URL.revokeObjectURL(url);
  },[blob]);
  return <img src={src} className="h-28 w-full object-contain" alt="Embedded thumbnail"/>;
}

interface Props {
  layer:Layer|null;
  select:(layer:Layer)=>void;
  manual:string;
  tune:(gain:number)=>void;
}

export function GuidedLab({layer,select,manual,tune}:Props){
  const { t, label: translate } = useLanguage();
  const {result,progress,error,rerun}=useScan();
  const {previewUrl,setProcessedOutput,clearProcessedOutput}=useWorkspaceStore();
  const [index,scrub]=useState(0);
  // A repeated click is a new preview even when the finding has no hotspot.
  const [preview,setPreview]=useState<{target?:Box}>();
  const focus=(target?:Box)=>setPreview({target});
  const report=result?.report;
  const ghost=report?.ghost;
  const thumb=report?.thumbnail;
  const key=layer==='ghost'?'ghost'+index:layer;
  const blob=key?result?.images[key]:undefined;
  const current=ghost?.curve[index];
  const finding=report?.findings.find(f=>f.layer===layer);
  const regions=layer==='ghost'?current?.regions:finding?.regions;
  const pairs=layer==='clone'?report?.pairs:undefined;
  useForensicStage(previewUrl,key,regions,pairs,layer?preview:undefined);
  useEffect(()=>{
    if(!layer) return;
    if(!blob || !report){clearProcessedOutput();return;}
    setProcessedOutput(blob,{label:titles[layer],width:report.width,height:report.height,
      comparable:true,durationMs:report.durationMs,mimeType:blob.type,sizeBytes:blob.size,filename:'scan-'+key+'.png'});
    return ()=>{
      const state=useWorkspaceStore.getState();
      if(state.processedBlob===blob) state.clearProcessedOutput();
    };
  },[blob,layer,key,report,setProcessedOutput,clearProcessedOutput]);
  const choose=(next:Layer,i=ghost?ghost.curve.indexOf(ghost.best):0)=>{
    select(next);
    scrub(i);
    const box=next==='clone'?report?.pairs[0]?.sourceBox:next==='ghost'?ghost?.curve[i]?.regions[0]:
      report?.findings.find(f=>f.layer===next)?.regions[0];
    focus(box && {...box});
  };
  return <PanelCard className="min-w-0 space-y-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{t('Top findings')}</h2>
      {report && <span className="font-mono text-xs">{report.width} × {report.height} · {report.durationMs} ms</span>}
      <ActionButton size="sm" variant="secondary" onClick={()=>{focus(undefined);rerun();}}>{t('Re-run Scan')}</ActionButton>
    </div>
    {error?<p role="alert" className="text-danger">{error}</p>:!report?
      <div role="status">{t('Scanning locally…')} <progress className="w-full" value={progress} max={100}/></div>:<>
      <p className="font-semibold">{translate(report.status)}</p>
      <p className="text-xs text-ink-secondary">Screening signals only. Resizing and normal processing can hide or mimic edits.</p>
      <div className="divide-y divide-border-subtle">
        {report.findings.map(f=><button key={f.layer} disabled={f.severity==='not_applicable'}
          aria-pressed={layer===f.layer} onClick={()=>choose(f.layer)}
          className="block w-full rounded-control p-2 text-start enabled:hover:bg-surface-2 aria-pressed:bg-accent-soft">
          <span className="flex flex-wrap items-center justify-between gap-1 font-semibold">{translate(titles[f.layer])}
            <span className={'rounded-full px-2 py-0.5 text-xs '+badge[f.severity]}>{translate(f.severity.replace('_',' '))}</span>
          </span>
          <span className="text-xs text-ink-secondary">{f.summary}</span>
        </button>)}
      </div>
      <ActionButton size="sm" variant={layer==='gradient'?'primary':'secondary'} onClick={()=>choose('gradient')}>{t('Luminance Gradient')}</ActionButton>
      {thumb && <div className="space-y-2 text-xs">
        <div className="grid grid-cols-2 gap-2 text-center">
          <div><img src={previewUrl??undefined} alt="Main" className="h-28 w-full object-contain"/>Main Image</div>
          <div><Preview blob={thumb.blob}/>Embedded Thumbnail</div>
        </div>
        <strong className={thumb.mismatch?badge.anomaly:badge.clean}>{thumb.mismatch?'Mismatch detected — possible crop/edit':'Matches main image'}</strong>
        <p className="font-mono">Difference {(100*thumb.difference).toFixed(1)}% · Aspect Δ {(100*thumb.aspect).toFixed(1)}% · Hash {thumb.distance}/64</p>
      </div>}
      {ghost && (layer==='ghost'||layer==='minimum') && <div className="space-y-2 text-xs">
        <p>Mean absolute error by quality · Table estimates describe the saved JPEG. A local minimum alone cannot confirm double compression.</p>
        {ghost.dips.length>0 && <p>Interior error dip at Q{ghost.dips.join(', Q')}. Check for earlier compression or encoder differences.</p>}
        <div className="flex items-end justify-between gap-1">
          {ghost.curve.map((v,i)=><button key={v.quality} className="flex-1 font-mono" onClick={()=>choose('ghost',i)}>
            {v.mean.toFixed(1)}
            <span className={'block '+(index===i?'bg-accent':'bg-ink-secondary')} style={{height:2+32*v.mean/Math.max(.01,...ghost.curve.map(c=>c.mean))}}/>
            {v.quality}
          </button>)}
        </div>
        <input type="range" className="w-full" aria-label="Ghost quality" min={0} max={5} value={index} onChange={e=>choose('ghost',+e.target.value)}/>
        <div className="flex flex-wrap gap-2">
          <ActionButton size="sm" onClick={()=>choose('ghost')}>Auto-Tune · Q{ghost.best.quality}</ActionButton>
          <ActionButton size="sm" variant="secondary" onClick={()=>choose('minimum')}>Minimum error map</ActionButton>
        </div>
        {layer==='minimum' && <p>Red Q55 → violet Q96 · Grey means near-tied errors or too few non-edge pixels.</p>}
      </div>}
    </>}
    <h3 className="font-semibold">{layer?translate(titles[layer])+(layer==='ghost' && current?' · Q'+current.quality:''):manual}</h3>
    {regions?.map((r,i)=><button key={r.id} className="block text-start text-xs hover:underline" onClick={()=>focus({...r})}>
      #{i+1} ({Math.round(r.x*report!.width)}, {Math.round(r.y*report!.height)}) · {r.explanation}
    </button>)}
    {pairs?.map((p,i)=><div className="flex flex-wrap gap-2 text-xs" key={i}>
      <button onClick={()=>focus({...p.sourceBox})}>#{i+1}A ↗</button>
      <button onClick={()=>focus({...p.targetBox})}>#{i+1}B ↗</button>
      {p.matchCount} overlapping matches · {Math.round(p.confidence*100)}% support score
    </div>)}
    <FieldGuide mode={layer??manual}/>
    {(layer??manual)==='ela' && report && <ActionButton size="sm" onClick={()=>tune(report.gain)}>Auto-Tune ELA · Q90 · {report.gain}×</ActionButton>}
  </PanelCard>;
}
