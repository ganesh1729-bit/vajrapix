import { createC2pa, Reader, Context } from '@contentauth/c2pa-web';
import wasmSrc from '@contentauth/c2pa-web/resources/c2pa.wasm?url';

type Status = 'none' | 'verified_cryptographic' | 'tampered_or_invalid' | 'unsupported_or_error';
type Entry = Record<string, unknown>;
const record = (v: unknown): Entry => v && typeof v === 'object' ? v as Entry : {};
const list = (v: unknown) => Array.isArray(v) ? v.map(record) : [];
const str = (v: unknown) => typeof v === 'string' ? v : '';
const codes = (v: unknown) => list(v).map(s => str(s.code)).filter(Boolean);

function claim(label: string, m: Entry) {
  const signature = record(m.signature_info);
  const assertions = list(m.assertions).map(a => record(a.data));
  const actions = assertions.flatMap(a => list(a.actions));
  const digitalSourceType = [...new Set([...actions,...assertions].map(a => str(a.digitalSourceType)).filter(Boolean))];
  const ingredients = list(m.ingredients).map(i => ({
    title: str(i.title), manifest: str(i.active_manifest), relationship: str(i.relationship),
  }));
  return {
    label, title: str(m.title), issuer: str(signature.issuer), signatureTime: str(signature.time),
    claimGenerator: list(m.claim_generator_info).map(g => [str(g.name),str(g.version)].join(' ').trim()).join(', ') || str(m.claim_generator),
    actions: actions.map(a => str(a.action)).filter(Boolean), digitalSourceType,
    aiGenerated: digitalSourceType.some(t => /(?:^|[/#])(?:trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia)$/i.test(t)),
    ingredients, ingredientCount: ingredients.length,
  };
}

export interface C2paVerificationResult {
  status: Status;
  active?: ReturnType<typeof claim>;
  manifests: ReturnType<typeof claim>[];
  validationStatus: string[];
  note: string;
  trust: string;
}

function outcome(status: Status, note: string): C2paVerificationResult {
  return {status, note, trust:'Certificate Trust List not checked offline', manifests:[], validationStatus:[]};
}

export function normalizeManifest(payload: unknown): C2paVerificationResult {
  const store = record(payload);
  const manifests = Object.entries(record(store.manifests)).map(([label,m]) => claim(label,record(m)));
  const active = manifests.find(m => m.label === store.active_manifest);
  const results = record(store.validation_results);
  const checks = record(results.activeManifest ?? results.active_manifest);
  const success = codes(checks.success);
  const failures = [...codes(checks.failure), ...list(results.ingredientDeltas).flatMap(i => codes(record(i.validationDeltas).failure))];
  const validationStatus = [...new Set([...codes(store.validation_status), ...success, ...codes(checks.informational), ...failures])];
  const mismatch = validationStatus.some(c => /mismatch|tamper/i.test(c));
  const invalid = mismatch || failures.length > 0 || store.validation_state === 'Invalid';
  // Never infer a successful check from an empty error list or a manifest alone.
  const verified = active && ['Valid','Trusted'].includes(str(store.validation_state)) &&
    success.includes('claimSignature.validated') && success.some(c => /^assertion\.(dataHash|boxesHash|bmffHash|collectionHash)\.match$/.test(c));
  const result = invalid ? outcome('tampered_or_invalid', mismatch ? 'Tampered / Hash Mismatch Detected' : 'Invalid credential · review validation failures')
    : verified ? outcome('verified_cryptographic','Cryptographic Integrity Verified (offline — signature & pixel hash match)')
    : outcome('unsupported_or_error','Insufficient signature or asset hash evidence');
  return {...result, active, manifests, validationStatus};
}

let instance: ReturnType<typeof createC2pa> | undefined;
export async function verifyC2pa(blob: Blob): Promise<C2paVerificationResult> {
  try {
    instance ??= createC2pa({wasmSrc}).catch(error => { instance = undefined; throw error; });
    const c2pa = await instance;
    const context = new Context({ verify: { verifyTrust:false, remoteManifestFetch:false, ocspFetch:false } });
    const reader = await Reader.fromBlob(c2pa, blob.type, blob, context);
    if (!reader) return outcome('none','No embedded Content Credentials');
    try {
      return normalizeManifest(await reader.manifestStore());
    } finally {
      await reader.free();
    }
  } catch (error) {
    const message = String(error);
    if (/JumbfNotFound|no (?:jumbf|manifest|claim) (?:data |store )?found/i.test(message))
      return outcome('none','No embedded Content Credentials');
    if (/hash.*mismatch|signature.*mismatch/i.test(message))
      return outcome('tampered_or_invalid','Tampered / Hash Mismatch Detected');
    return outcome('unsupported_or_error','Cannot verify locally. Check the file format and local verifier availability.');
  }
}
