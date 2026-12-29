/// <reference types="vite/client" />
import argonSource from 'hash-wasm/dist/argon2.umd.min.js?raw';
import { HTML_IMAGE_TYPES, VJ_SIGNATURE, VJ_VERSION, type HtmlVaultOptions } from '../../types/vault';

interface ViewerOptions {
  title?: string;
  /** For a raw AES-GCM ciphertext with appended tag. Omit for a complete VJIM vault. */
  pbkdf2?: {
    salt: Uint8Array;
    iv: Uint8Array;
    iterations: number;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  };
}

export function hasNoExternalUrls(html: string): boolean {
  return !/https?:\/\//i.test(html);
}

function base64(bytes: Uint8Array) {
  const parts: string[] = [];
  // Multiples of three keep padding confined to the last block.
  for (let i = 0; i < bytes.length; i += 24576) {
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
  }
  return parts.join('');
}

export function createSelfDecryptingHtml(
  encryptedPayload: Uint8Array | HtmlVaultOptions,
  options: ViewerOptions = {},
): string {
  const vault = encryptedPayload instanceof Uint8Array;
  const bytes = vault ? encryptedPayload : new Uint8Array(encryptedPayload.vaultBytes);
  if (bytes.length <= 16) throw new Error('The encrypted image is missing or incomplete.');
  const title = options.title || (!vault && encryptedPayload.title) || 'Locked image';
  const safeTitle = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll(':', '&#58;');
  const p = options.pbkdf2;
  if (p && (p.iv.length !== 12 || p.salt.length < 16 || !Number.isInteger(p.iterations) ||
      p.iterations < 1 || p.iterations > 10000000)) throw new Error('Invalid PBKDF2 settings.');
  const config = p ? { ...p, salt: base64(p.salt), iv: base64(p.iv) } : null;
  // Preserve the library's attribution without including its package URL.
  const library = p ? '' : argonSource.replace(/https?:\/\//gi, '');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safeTitle}</title>
<style>
body{margin:0;background:#f3f1ea;color:#202720;font:16px system-ui}
main{max-width:34rem;margin:10vh auto;padding:2rem}
small,a{color:#076548;font-weight:650}
input,button{font:inherit;box-sizing:border-box;padding:.85rem;border-radius:.6rem;border:1px solid #bbb}
input{width:100%;margin:.5rem 0 1rem}
button{background:#133f33;color:white;cursor:pointer}
img{max-width:100%;max-height:60vh;border-radius:.6rem;margin-bottom:1rem}
</style></head>
<body><main><small>VAJRAPIX · OFFLINE</small><h1>${safeTitle}</h1>
<form><label>Password<input required type="password" autocomplete="current-password"></label>
<button>Unlock image</button></form>
<p role="status">Your password and image stay on this device.</p>
<section hidden><img alt="Unlocked image"><br><a download>Download image</a></section>
</main>
<script id="payload" type="application/octet-stream">${base64(bytes)}</script>
<script>${library}</script>
<script>
const settings = ${JSON.stringify(config).replaceAll('<', '\\u003c')};
${viewer}
</script></body></html>`;
  if (!hasNoExternalUrls(html)) throw new Error('Unexpected external URL in offline viewer.');
  return html;
}

// Keep this script independent of module scope and bundler transformations.
const viewer = String.raw`
const get = selector => document.querySelector(selector);
const decode = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json = bytes => JSON.parse(new TextDecoder().decode(bytes));
async function aes(raw) {
  try { return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); }
  finally { raw.fill(0); }
}

async function openImage(bytes, password) {
  const api = crypto.subtle;
  if (settings) {
    const key = await api.importKey('raw', password, 'PBKDF2', false, ['deriveKey']);
    const derived = await api.deriveKey({
      name: 'PBKDF2', hash: 'SHA-256', salt: decode(settings.salt), iterations: settings.iterations
    }, key, {name:'AES-GCM', length:256}, false, ['decrypt']);
    const raw = await api.decrypt({name:'AES-GCM', iv:decode(settings.iv)}, derived, bytes);
    return {mimeType:settings.mimeType, data:new Uint8Array(raw)};
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (view.getUint32(0) !== ${VJ_SIGNATURE} || bytes[4] !== ${VJ_VERSION}) throw Error();
  const end = 8 + view.getUint16(6);
  const header = json(bytes.subarray(8, end));
  let budget = 2 * 262144 * 6;
  let dek;
  for (const slot of header.slots) {
    if (slot.type !== 'passphrase' || slot.kdf !== 'argon2id') continue;
    const {memorySize, iterations, parallelism, hashLength} = slot.params;
    const salt = decode(slot.salt);
    if (![memorySize,iterations,parallelism].every(Number.isInteger) ||
        memorySize < 19456 || memorySize > 262144 || iterations < 2 || iterations > 6 ||
        parallelism < 1 || parallelism > 4 || hashLength !== 32 || salt.length !== 16) throw Error();
    budget -= memorySize * iterations;
    if (budget < 0) throw Error();
    const key = await aes(await hashwasm.argon2id({
      password, salt, memorySize, iterations, parallelism, hashLength, outputType:'binary'
    }));
    try {
      dek = await aes(new Uint8Array(await api.decrypt(
        {name:'AES-GCM', iv:decode(slot.wrapIv)}, key, decode(slot.wrappedDek))));
      break;
    } catch { /* Try the next password slot. */ }
  }
  if (!dek) throw Error();
  const plain = await api.decrypt({
    name:'AES-GCM', additionalData:bytes.subarray(0,end), iv:bytes.subarray(end,end+12)
  }, dek, bytes.subarray(end+12));
  const length = new DataView(plain).getUint32(0);
  const {mimeType} = json(new Uint8Array(plain,4,length));
  return {mimeType, data:new Uint8Array(plain,4+length)};
}

let url;
addEventListener('pagehide', () => { if (url) URL.revokeObjectURL(url); });
get('form').onsubmit = async event => {
  event.preventDefault();
  const status = get('[role=status]');
  if (!globalThis.crypto?.subtle) {
    status.textContent = 'Open this file in a browser with Web Crypto support.';
    return;
  }
  get('button').disabled = true;
  status.textContent = 'Unlocking…';
  const password = new TextEncoder().encode(get('input').value);
  get('input').value = '';
  try {
    const {mimeType, data} = await openImage(decode(get('#payload').textContent), password);
    try {
      if (!${JSON.stringify(HTML_IMAGE_TYPES)}.includes(mimeType) || !data.length) throw Error();
      url = URL.createObjectURL(new Blob([data], {type:mimeType}));
    } finally { new Uint8Array(data.buffer).fill(0); }
    get('img').src = get('a').href = url;
    get('a').download = 'image.' + mimeType.slice(6);
    get('section').hidden = false;
    get('form').hidden = true;
    status.textContent = 'Image unlocked locally.';
  } catch {
    status.textContent = 'Check the password and make sure the file is intact and password-protected.';
  } finally {
    password.fill(0);
    get('button').disabled = false;
  }
};
`;
