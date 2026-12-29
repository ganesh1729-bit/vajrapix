import { inspectVjHeader, lockToVj, unlockFromVj } from '../core/vault/vjCodec';
import { createPolyglotPng, extractVjFromPolyglotPng } from '../core/vault/polyglotPng';
import { generateX25519KeyPair, exportX25519KeyPair, toBase64Url, fromBase64Url } from '../core/vault/x25519';
import type { PolyglotPngOptions, HtmlVaultOptions, EncryptedPdfOptions } from '../types/vault';

async function coverPng({ type, imageBytes }: PolyglotPngOptions['cover']) {
  const bitmap = await createImageBitmap(new Blob([imageBytes]));
  try {
    // Downsample before interpolation so the cover never contains a sharp original.
    const scale = Math.min(1, (type === 'decoy' ? 1600 : 12) / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Cannot render the cover in this browser.');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (type === 'decoy') return (await canvas.convertToBlob()).arrayBuffer();
    const blurred = new OffscreenCanvas(canvas.width * 60, canvas.height * 60);
    const target = blurred.getContext('2d');
    if (!target) throw new Error('Cannot blur the cover in this browser.');
    target.imageSmoothingQuality = 'high';
    target.drawImage(canvas, 0, 0, blurred.width, blurred.height);
    return (await blurred.convertToBlob()).arrayBuffer();
  } finally {
    bitmap.close();
  }
}

export const vaultApi = {
  inspectVjHeader, lockToVj, unlockFromVj,
  async createPolyglotPng({ cover, vaultBytes }: PolyglotPngOptions) {
    return createPolyglotPng(new Uint8Array(await coverPng(cover)), new Uint8Array(vaultBytes)).slice().buffer;
  },
  extractVjFromPolyglotPng(buffer: ArrayBuffer) {
    return extractVjFromPolyglotPng(new Uint8Array(buffer))?.slice().buffer ?? null;
  },
  async createSelfDecryptingHtml(options: HtmlVaultOptions) {
    return (await import('../core/vault/htmlVault')).createSelfDecryptingHtml(options);
  },
  async createEncryptedPdf(options: EncryptedPdfOptions) {
    return (await (await import('../core/vault/encryptedPdf')).createEncryptedPdf(options)).slice().buffer;
  },
  async generateKeys() {
    const keys = await exportX25519KeyPair(await generateX25519KeyPair());
    const raw = new Uint8Array(keys.privateKey);
    try {
      return { publicKey: toBase64Url(new Uint8Array(keys.publicKey)), privateKey: toBase64Url(raw) };
    } finally {
      raw.fill(0);
    }
  },
  recipientBytes(value: string) {
    const bytes = fromBase64Url(value);
    if (bytes.length !== 32) throw new Error('Enter a raw X25519 public key in base64url.');
    return bytes.buffer;
  },
  async privateKey(value: string) {
    let raw: Uint8Array<ArrayBuffer> | undefined;
    try {
      raw = fromBase64Url(value);
      return await crypto.subtle.importKey('pkcs8', raw, 'X25519', false, ['deriveBits']);
    } catch {
      throw new Error('Enter a PKCS#8 X25519 private key in base64url.');
    } finally {
      raw?.fill(0);
    }
  },
};
