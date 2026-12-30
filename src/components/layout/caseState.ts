import { wrap } from 'comlink';
import type { check } from '../../core/provenance/credentials.worker';
import { createContext } from 'react';
import { create } from 'zustand';
import type { Comparison } from '../../core/forensics/imageDiff';
import type { ForensicTriageReport, ScanResult } from '../../core/forensics/triage';
import type { C2paVerificationResult } from '../../core/provenance/c2paVerifier';
import { useWorkspaceStore, type SessionImage } from '../../store/useWorkspaceStore';

export const ViewerHost = createContext<HTMLDivElement|null>(null);
interface Evidence {
  // Workspace references use the URL so removed layers can release their buffers.
  selectedB?: File | string | null;
  comparison?: Comparison;
  triage?: ForensicTriageReport;
  c2pa?: C2paVerificationResult;
  checking?: boolean;
  error?: string;
}
export const useCompareRequest=create<boolean>(()=>false);
const cache=new WeakMap<ArrayBuffer,Evidence>();
const useChanges=create<number>(()=>0);
export function saveEvidence(source:ArrayBuffer,patch:Evidence) {
  cache.set(source,{...cache.get(source),...patch});
  useChanges.setState(n=>n+1);
}
export function selectComparison(source:ArrayBuffer, next:File | SessionImage | null) {
  const selectedB = next && 'previewUrl' in next ? next.previewUrl : next;
  if (cache.get(source)?.selectedB !== selectedB)
    saveEvidence(source,{selectedB,comparison:undefined});
}
export function comparisonFor(source:ArrayBuffer, history:SessionImage[]) {
  const saved = cache.get(source)?.selectedB;
  if (saved === undefined) return history[0];
  return typeof saved === 'string' ? history.find(item=>item.previewUrl===saved) : saved;
}
export function comparisonEvidence(source:ArrayBuffer, history:SessionImage[]) {
  return comparisonFor(source,history) ? cache.get(source)?.comparison : undefined;
}
export function useEvidence():Evidence {
  const source=useWorkspaceStore(s=>s.originalBuffer);
  const history=useWorkspaceStore(s=>s.history);
  useChanges();
  return source ? {...cache.get(source),comparison:comparisonEvidence(source,history)} : {};
}
// The Inspector can export a complete report without first opening the lab.
export async function reportTriage(source:ArrayBuffer){
  const saved=cache.get(source)?.triage;
  if(saved) return saved;
  const worker=new Worker(new URL('../../core/forensics/forensics.worker.ts',import.meta.url),{type:'module'});
  try {
    const report=await new Promise<ForensicTriageReport>((resolve,reject)=>{
      worker.onerror=()=>reject(Error('Local scan unavailable'));
      worker.onmessage=({data}:MessageEvent<ScanResult|{progress:number}|{error:string}>)=>{
        if('error' in data) reject(Error(data.error));
        if('report' in data) resolve(data.report);
      };
      worker.postMessage(new Blob([source]));
    });
    saveEvidence(source,{triage:report});
    return report;
  } finally {worker.terminate();}
}

function createVerifier(){
  const worker=new Worker(new URL('../../core/provenance/credentials.worker.ts',import.meta.url),{type:'module'});
  return {worker,read:wrap<typeof check>(worker)};
}
let verifier: ReturnType<typeof createVerifier> | undefined;
function verifyC2pa(blob: Blob) {
  const {worker,read} = verifier ??= createVerifier();
  return new Promise<C2paVerificationResult>((resolve,reject)=>{
    const fail=()=>{worker.terminate();if(worker===verifier?.worker) verifier=undefined;reject(Error('Verifier unavailable'));};
    const timer=setTimeout(fail,90000);
    worker.addEventListener('error',fail);
    void read(blob).then(resolve,reject).finally(()=>{
      clearTimeout(timer);
      worker.removeEventListener('error',fail);
    });
  });
}
export async function checkSignature(source:ArrayBuffer,type:string) {
  if(cache.get(source)?.checking) return;
  saveEvidence(source,{checking:true,error:undefined});
  try {
    const c2pa=await verifyC2pa(new Blob([source],{type}));
    saveEvidence(source,{c2pa});
  } catch {
    saveEvidence(source,{error:'Local verification engine unavailable. Load the engine before going offline.'});
  } finally {saveEvidence(source,{checking:false});}
}
