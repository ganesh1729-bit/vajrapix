import { useState } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useAiStore } from '../../store/useAiStore';
import { downloadBlob, stripFileExtension } from '../../utils/format';
import { reportTriage, useEvidence } from './caseState';
import { ActionButton } from '../common/ActionButton';

async function snapshot(source:ArrayBuffer, type:string){
  const bitmap=await createImageBitmap(new Blob([source],{type}));
  try {
    const factor=Math.min(1,800/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*factor));
    canvas.height=Math.max(1,Math.round(bitmap.height*factor));
    canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.85);
  } finally {bitmap.close();}
}

export function CaseExport(){
  const {inspectResult,dimensions,originalBuffer,name,mimeType,sizeBytes,showToast}=useWorkspaceStore();
  const ai=useAiStore(s=>s.aiDetectionResult);
  const {triage,comparison,c2pa,checking}=useEvidence();
  const [busy,set]=useState(false);
  async function save(format:'json'|'html'){
    if(!inspectResult || !dimensions || !originalBuffer) return;
    set(true);
    try {
      const {caseReport,caseHtml}=await import('../../core/export/caseReport');
      const {metadata:m,sha256,risk}=inspectResult;
      const report=await caseReport({timestamp:new Date().toISOString(),
        file:{name,sha256,width:dimensions.width,height:dimensions.height,mimeType,sizeBytes},
        metadata:{format:m.format,tagCount:m.totalTagCount,device:m.device,software:m.software,dateTaken:m.dateTaken,
          latitude:m.gps?.latitude,longitude:m.gps?.longitude,risk},triage:await reportTriage(originalBuffer),comparison,c2pa,
        ai:ai?{probability:ai.aiProbability,model:ai.modelId}:undefined});
      const html=format==='html';
      const content=html?caseHtml(report,await snapshot(originalBuffer,mimeType)):JSON.stringify(report,null,2);
      if(useWorkspaceStore.getState().originalBuffer===originalBuffer)
        downloadBlob(new Blob([content],{type:html?'text/html':'application/json'}),stripFileExtension(name)+'-case.'+format);
    } catch {showToast('Could not build the case report. Try JSON or reopen the file.','danger');}
    finally {set(false);}
  }
  return <section className="space-y-2 rounded-panel border border-border-subtle bg-surface-1 p-3">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto text-sm font-bold">{busy?'Building report…':'Export Case Report'}</h2>
      {(['json','html'] as const).map(f=><ActionButton key={f} size="sm" variant="secondary"
        disabled={busy||checking||!inspectResult} onClick={()=>void save(f)}>{f==='html'?'HTML / PDF':'JSON'}</ActionButton>)}
    </div>
    <p className="text-xs text-ink-secondary">Includes sensitive metadata and completed checks. HTML includes a preview.
      {' '}Triage {triage?'included':'will run locally'} · A/B {comparison?'included':'not compared'}</p>
  </section>;
}
