import { expose } from 'comlink';
import type { C2paVerificationResult } from './c2paVerifier';

export async function check(blob:Blob):Promise<C2paVerificationResult>{
  const {verifyC2pa}=await import('./c2paVerifier');
  return verifyC2pa(blob);
}
expose(check);
