import { checkSignature, useEvidence } from '../../components/layout/caseState';
import { ActionButton } from '../../components/common/ActionButton';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export function Credentials(){
  const {originalBuffer,mimeType,inspectResult}=useWorkspaceStore();
  const {c2pa,checking,error}=useEvidence();
  if(!originalBuffer) return null;
  const verified=c2pa?.status==='verified_cryptographic';
  const invalid=c2pa?.status==='tampered_or_invalid';
  const marker=inspectResult?.evidence.aiMarkers.some(m=>m.includes('C2PA'));
  return <section className="space-y-2 rounded-control border border-border-subtle bg-surface-2 p-3 text-sm [overflow-wrap:anywhere]">
    <h3 className="font-bold">Content Credentials · C2PA</h3>
    {!c2pa && <p>{marker?'Embedded marker detected · signature unchecked':'Check for a signed manifest. First use loads the local verifier (8.9 MiB).'}</p>}
    <ActionButton size="sm" disabled={checking} onClick={()=>void checkSignature(originalBuffer,mimeType)}>
      {checking?'Verifying locally…':'Verify Cryptographic Signature'}
    </ActionButton>
    {error && <p role="alert">{error}</p>}
    {c2pa && <>
      <p role="status" className={'font-bold '+(invalid?'text-danger':verified?'text-accent':'text-warning')}>{c2pa.note}</p>
      <p className="text-xs">{c2pa.trust}. Integrity does not establish identity or truth.</p>
      {c2pa.manifests.map(m=><details key={m.label} open={m.label===c2pa.active?.label} className="space-y-1">
        <summary>{m.label===c2pa.active?.label?'Active claim':'Related claim'} · {m.title||m.label}</summary>
        {m.aiGenerated && <strong className="rounded-control bg-warning-soft p-1 text-warning">AI origin declared</strong>}
        <p className="font-mono text-xs">{m.label}</p>
        <p>Issuer · {m.issuer||'Unknown'}</p><p>Generator · {m.claimGenerator||'Unknown'}</p>
        {m.signatureTime && <p>Signed · {m.signatureTime}</p>}
        <p>Actions · {m.actions.join(' → ')||'None declared'}</p>
        {m.digitalSourceType.map(t=><p key={t}>{t}</p>)}
        <p>Ingredients · {m.ingredientCount}</p>
        {m.ingredients.map((v,i)=><p key={i}>{v.relationship} · {v.title} {v.manifest}</p>)}
      </details>)}
      {!!c2pa.validationStatus.length && <details><summary>Validation codes</summary>
        {c2pa.validationStatus.map(c=><p key={c} className="font-mono text-xs">{c}</p>)}</details>}
    </>}
  </section>;
}
