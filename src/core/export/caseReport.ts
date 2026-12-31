import { version } from '../../../package.json';
import type { ForensicTriageReport } from '../forensics/triage';
import type { Comparison } from '../forensics/imageDiff';
import type { C2paVerificationResult } from '../provenance/c2paVerifier';

export interface CaseInput {
  timestamp:string;
  file:{name:string;sha256:string;width:number;height:number;mimeType:string;sizeBytes:number};
  metadata:Record<string,unknown>;
  triage?:Pick<ForensicTriageReport,'width'|'height'|'status'|'findings'|'pairs'|'thumbnail'|'ghost'>;
  comparison?:Comparison;
  c2pa?:C2paVerificationResult;
  ai?:{probability:number;model:string};
}

async function digest(text:string){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}

export async function caseReport({timestamp,file,metadata,triage,comparison,c2pa,ai}:CaseInput){
  const thumb=triage?.thumbnail;
  const evidence={version,timestamp,file,metadata,
    thumbnailDiff:thumb?{mismatch:thumb.mismatch,distance:thumb.distance,difference:thumb.difference,aspect:thumb.aspect}:
      triage?'No readable EXIF preview':'Not scanned',
    triage:triage?{width:triage.width,height:triage.height,status:triage.status,findings:triage.findings,
      pairs:triage.pairs,ghost:triage.ghost}:null,c2pa:c2pa??null,comparison:comparison??null,ai:ai??null};
  return {evidence,evidenceSha256:await digest(JSON.stringify(evidence))};
}

const escapeText=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
  .replace(/https?:\/\//gi,v=>v.slice(0,-2)+'&#47;&#47;');
const section=(title:string,value:unknown)=>'<h2>'+title+'</h2><pre>'+escapeText(JSON.stringify(value??'Not run',null,2))+'</pre>';

export function caseHtml({evidence:e,evidenceSha256}:Awaited<ReturnType<typeof caseReport>>,snapshot:string){
  const photo=/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(snapshot)?'<img alt="Evidence preview" src="'+snapshot+'">':'';
  const findings=e.triage?.findings.map(f=>'<article><b class="'+escapeText(f.severity)+'">'+
    escapeText(f.severity.replace('_',' '))+'</b> '+escapeText(f.layer+' · '+f.summary)+'</article>').join('')??'Not scanned';
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-hashes' 'sha256-MguIPR6qNR8D3B+eAlK+bIRTZe8t3wkOY4B/56Me9FU='; base-uri 'none'; form-action 'none'">
<title>Vajrapix · Case report</title>
<style>
body{font:15px/1.55 system-ui;color:#292822;max-width:850px;margin:auto;padding:4%}
header,footer{border-top:3px solid #196650;padding-top:1em}h1{margin:0;overflow-wrap:anywhere}h2{font-size:18px;break-after:avoid}
img{max-width:100%;max-height:340px}button{float:right;padding:10px;border:0;background:#196650;color:white;cursor:pointer}
article{margin:12px 0;break-inside:avoid}b{background:#eee;padding:4px 8px;border-radius:5px}
.clean{color:#165640;background:#d4f6e2}.anomaly{color:#97251d;background:#ffe3db}.inspect{color:#815600;background:#fff0cf}
pre,code{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 monospace}pre{background:#f6f5ef;padding:14px}
footer{color:#574f45}@media print{button{display:none}body{padding:0}*{print-color-adjust:exact}}
</style><body><header><button onclick="window.print()">Print / Save PDF</button>
Vajrapix ${escapeText(e.version)} · Offline case report · ${escapeText(e.timestamp)}
<h1>${escapeText(e.file.name)}</h1></header>${photo}
<h2>SHA-256 evidence chain</h2>Original file<br><code>${escapeText(e.file.sha256)}</code><br>
Evidence JSON including the original digest (compact UTF-8)<br><code>${escapeText(evidenceSha256)}</code>
<h2>Forensic triage</h2>${findings}
${section('File',e.file)}${section('Metadata summary',e.metadata)}${section('Thumbnail comparison',e.thumbnailDiff)}
${section('Content Credentials',e.c2pa)}${section('Triage and normalized hotspot coordinates',e.triage)}
${section('A/B comparison · PSNR null means identical RGB',e.comparison)}${section('AI detection',e.ai)}
<footer>Compression, resizing and ordinary processing can mimic or conceal edits. Classifier scores and similarity are screening signals.
A valid signature binds bytes to a claim. Signer trust and factual accuracy were not established. These hashes do not authenticate the report author.</footer></body></html>`;
}
