import { useEffect, useState } from 'react';
import { useWorkspaceStore, type SessionImage } from '../../store/useWorkspaceStore';
import { imageEngine } from '../../workers/workerClient';
import { comparisonEvidence, comparisonFor, saveEvidence, selectComparison, useEvidence } from '../../components/layout/caseState';
import { PanelCard } from '../../components/common/PanelCard';
import { ActionButton } from '../../components/common/ActionButton';
import type { InspectResult } from '../../types/metadata';
import type { DiffOutput } from '../../core/forensics/imageDiff';
import { CompareViewer, type Mode } from './CompareViewer';

function summary({filename,sha256,metadata,evidence}:InspectResult){
  return {filename,sha256,size:metadata.fileSizeBytes,format:metadata.format,tags:metadata.rawTags,tables:evidence.jpeg?.tables??[]};
}

export function CompareDiffPanel(){
  const {history,originalBuffer,previewUrl,inspectResult,layers,name,mimeType}=useWorkspaceStore();
  const {selectedB}=useEvidence();
  const second=originalBuffer && comparisonFor(originalBuffer,history);
  const choose=(next:File|SessionImage|null)=>originalBuffer && selectComparison(originalBuffer,next);
  const [output,finish]=useState<DiffOutput>();
  const [error,fail]=useState('');
  const [mode,select]=useState<Mode>('Split wipe');
  const [gain,amplify]=useState(5),[opacity,blend]=useState(50),[blink,toggle]=useState(false);
  useEffect(()=>{
    finish(undefined);fail('');toggle(false);
    if(!originalBuffer || !inspectResult) return;
    if(!second) {
      if(typeof selectedB==='string') selectComparison(originalBuffer,null);
      return;
    }
    if(selectedB===undefined) {
      selectComparison(originalBuffer,second);
      return;
    }
    let worker:Worker|undefined,live=true;
    const reject=(message:string)=>{if(live) fail(message);worker?.terminate();};
    async function run(b:File|SessionImage,a:ArrayBuffer,first:InspectResult){
      const buffer=b instanceof File?await b.arrayBuffer():b.originalBuffer;
      if(!live) return;
      const report=await imageEngine.inspectImage(buffer,b.name,false);
      if(!live) return;
      worker=new Worker(new URL('../../core/forensics/diff.worker.ts',import.meta.url),{type:'module'});
      worker.onerror=()=>reject('Comparison failed. Try a smaller image.');
      worker.onmessage=({data}:MessageEvent<DiffOutput|{error:string}>)=>{
        if(!live || comparisonFor(a,useWorkspaceStore.getState().history)!==b) return;
        if('error' in data) return reject(data.error);
        if(!comparisonEvidence(a,useWorkspaceStore.getState().history)) saveEvidence(a,{comparison:data.metrics});
        finish(data);worker?.terminate();
      };
      worker.postMessage({a:new Blob([a],{type:mimeType}),b:b instanceof File?b:new Blob([buffer],{type:b.mimeType}),
        first:summary(first),second:summary(report)});
    }
    void run(second,originalBuffer,inspectResult).catch(()=>reject('Unable to read B. Choose a supported image.'));
    return ()=>{live=false;worker?.terminate();};
  },[second,selectedB,originalBuffer,inspectResult,mimeType]);
  const m=output?.metrics;
  const current=!layers && mode==='3D stack'?'Split wipe':mode;
  const modes:Mode[]=['Split wipe','Pixel diff heatmap','Flicker'];
  if(layers) modes.push('3D stack');
  return <PanelCard className="space-y-3 text-sm [overflow-wrap:anywhere]">
    <h2 className="font-bold">Compare / A/B Diff</h2>
    <p>A · {name}</p>
    <label className="block cursor-pointer rounded-control border border-dashed border-border-ink p-4 text-center hover:bg-surface-2 focus-within:ring"
      onDragOver={e=>{e.preventDefault();e.stopPropagation();}}
      onDrop={e=>{e.preventDefault();e.stopPropagation();if(e.dataTransfer.files[0]) choose(e.dataTransfer.files[0]);}}>
      Drop or choose Comparison Image B
      <input type="file" className="sr-only" accept="image/*" onChange={e=>{if(e.target.files?.[0]) choose(e.target.files[0]);e.target.value='';}}/>
    </label>
    {!!history.length && <select aria-label="Comparison image from workspace" className="w-full rounded-control bg-surface-2 p-2"
      value={history.findIndex(item=>item===second)} onChange={e=>choose(history[+e.target.value]??null)}>
      <option value={-1} disabled>Select from workspace</option>
      {history.map((item,i)=><option value={i} key={item.previewUrl}>{item.name}</option>)}
    </select>}
    {second && <p>B · {second.name} <button className="underline" onClick={()=>choose(null)}>Remove B</button></p>}
    {error?<p role="alert" className="text-danger">{error}</p>:second && !output && <p role="status">Aligning and comparing locally…</p>}
    {output && previewUrl && m && <>
      <CompareViewer mode={current} source={previewUrl} output={output} gain={gain} opacity={opacity} blink={blink}/>
      {m.width*m.originalHeight!==m.height*m.originalWidth && <p className="text-warning">Aspect ratio mismatch. B is stretched to A. Resampling can introduce differences.</p>}
      <div className="flex flex-wrap gap-2">{modes.map(v=><ActionButton key={v} size="sm" variant={current===v?'primary':'secondary'}
        onClick={()=>{select(v);toggle(false);}}>{v}</ActionButton>)}</div>
      {(current==='Pixel diff heatmap'||current==='3D stack') && <label>Gain · {gain}×
        <input className="w-full" type="range" min={1} max={20} value={gain} onChange={e=>amplify(+e.target.value)}/></label>}
      {current==='Flicker' && <>
        <label>B opacity · {opacity}%<input type="range" className="w-full" disabled={blink} min={0} max={100} value={opacity} onChange={e=>blend(+e.target.value)}/></label>
        <ActionButton size="sm" onClick={()=>toggle(!blink)}>{blink?'Stop blinking':'Blink A / B'}</ActionButton>
      </>}
      <section className="terminal space-y-1">
        <p className="text-signal">{m.changedPercent.toFixed(4)}% RGB changed · {m.changed} px</p>
        <p>PSNR {m.psnr===null?'∞':m.psnr.toFixed(2)} dB · dHash {m.dHashDistance}/64 · {m.similarity.toFixed(1)}% similar</p>
        <p>{m.width}×{m.height} → {m.originalWidth}×{m.originalHeight} · Δ {m.originalWidth-m.width} × {m.originalHeight-m.height} px</p>
        <p>{m.formats.join(' → ')} · Δ {m.sizeDelta} bytes</p>
        <p>JPEG tables {m.tableCounts.join(' → ')} · {m.tablesChanged?'changed':'unchanged'}</p>
      </section>
      <h3 className="font-bold">Metadata differences · {m.metadata.length}</h3>
      <div className="max-h-80 overflow-auto"><table className="w-full table-fixed text-left text-xs">
        <thead><tr><th>Tag</th><th>A</th><th>B</th></tr></thead>
        <tbody>{m.metadata.map(t=><tr key={t.key} className="border-t border-border-subtle align-top">
          <th className="py-2">{t.key}<br/><span className="text-accent">{t.change}</span></th>
          <td>{t.before??'—'}</td><td>{t.after??'—'}</td></tr>)}</tbody>
      </table></div>
    </>}
  </PanelCard>;
}
