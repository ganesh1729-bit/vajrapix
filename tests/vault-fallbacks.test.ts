import { runInNewContext } from 'node:vm';
import { encode, decode } from 'fast-png';
import { argon2id } from 'hash-wasm';
import { describe, expect, it } from 'vitest';
import { parsePngChunks } from '../src/core/binary/pngChunks';
import { createPolyglotPng, extractVjFromPolyglotPng } from '../src/core/vault/polyglotPng';
import { createSelfDecryptingHtml, hasNoExternalUrls } from '../src/core/vault/htmlVault';
import { createEncryptedPdf } from '../src/core/vault/encryptedPdf';

const png = Uint8Array.from(encode({ width: 1, height: 1, data: new Uint8Array([23, 32, 41, 255]) }));
const password = new TextEncoder().encode('test password');
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));

describe('PNG cover', () => {
  it('replaces only the trailer and preserves the decoded image and exact opaque bytes', () => {
    const payload = random(128);
    const old = createPolyglotPng(png, random(512));
    const result = createPolyglotPng(old, payload);
    expect(result.slice(0, png.length)).toEqual(png);
    const chunks = parsePngChunks(result);
    expect(chunks.pop()).toMatchObject({ type: 'Trailing', offset: png.length, length: payload.length });
    expect(chunks.every(chunk => chunk.isValidCrc)).toBe(true);
    expect(decode(result).data).toEqual(decode(png).data);
    expect(extractVjFromPolyglotPng(result)).toEqual(payload);
    expect(extractVjFromPolyglotPng(png)).toBeNull();
  });

  it('rejects broken IEND CRCs, lengths and truncation', () => {
    const broken = png.slice();
    broken[broken.length - 1] = 0;
    const oversized = png.slice();
    oversized[oversized.length - 12] = 255;
    for (const cover of [broken, oversized, png.slice(0, -1)]) {
      expect(() => createPolyglotPng(cover, random(4))).toThrow(/IEND/);
      expect(extractVjFromPolyglotPng(cover)).toBeNull();
    }
  });
});

// Execute the shipped scripts with the same Web Crypto and WebAssembly APIs as the recipient.
function reader(html: string) {
  expect(html).toMatch(/^<!doctype html>/);
  expect(html).toContain("connect-src 'none'");
  expect(hasNoExternalUrls(html)).toBe(true);
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  expect(scripts).toHaveLength(3);
  const source = scripts.slice(1).map(match => match[1]).join('\n');
  return runInNewContext(source + '\n(pass => openImage(decode(payload), pass))', {
    payload: scripts[0]![1], atob, crypto, TextEncoder, TextDecoder, Uint8Array, WebAssembly,
    addEventListener: () => undefined, document: { querySelector: () => ({}) },
  }) as (pass: Uint8Array) => Promise<{ mimeType: string; data: Uint8Array }>;
}

describe('offline viewer', () => {
  it('opens a PBKDF2 image and escapes untrusted titles', async () => {
    const salt = random(16);
    const iv = random(12);
    const iterations = 600000;
    const base = await crypto.subtle.importKey('raw', password, 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, png);
    const html = createSelfDecryptingHtml(new Uint8Array(encrypted), {
      title: '</title><script>https://example.invalid</script>',
      pbkdf2: { salt, iv, iterations, mimeType: 'image/png' },
    });
    expect(hasNoExternalUrls('HTTP://example.invalid')).toBe(false);
    const open = reader(html);
    await expect(open(random(8))).rejects.toThrow();
    expect((await open(password)).data).toEqual(png);
  });

  it('unwraps a VJIM password slot and authenticates the header offline', async () => {
    const salt = random(16);
    const wrapIv = random(12);
    const iv = random(12);
    const params = { memorySize: 19456, iterations: 2, parallelism: 1, hashLength: 32 };
    const raw = await argon2id({ ...params, salt, password, outputType: 'binary' });
    const aes = (bytes: Uint8Array<ArrayBuffer>) =>
      crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt']);
    const dek = random(32);
    const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: wrapIv }, await aes(Uint8Array.from(raw)), dek);
    const slot = {
      type: 'passphrase', kdf: 'argon2id', params, salt: Buffer.from(salt).toString('base64url'),
      wrapIv: Buffer.from(wrapIv).toString('base64url'), wrappedDek: Buffer.from(wrapped).toString('base64url'),
    };
    const header = Buffer.from(JSON.stringify({ slots: [slot] }));
    const aad = Buffer.concat([Buffer.from('VJIM'), Buffer.from([1, 1, 0, 0]), header]);
    aad.writeUInt16BE(header.length, 6);
    const metadata = Buffer.from(JSON.stringify({ mimeType: 'image/png' }));
    const plain = Buffer.concat([Buffer.alloc(4), metadata, png]);
    plain.writeUInt32BE(metadata.length);
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, await aes(dek), plain);
    const vault = Buffer.concat([aad, iv, Buffer.from(cipher)]);
    const open = reader(createSelfDecryptingHtml(vault));
    expect(await open(password)).toEqual({ mimeType: 'image/png', data: png });
    vault[5] = 3;
    await expect(reader(createSelfDecryptingHtml(vault))(password)).rejects.toThrow();
  });
});

it.each([
  ['a'.repeat(128), /127 UTF-8 bytes/],
  ['é'.repeat(64), /127 UTF-8 bytes/],
  ['Ⅷ'.repeat(32), /127 UTF-8 bytes/],
  ['private🔒', /Remove emoji/],
  ['abcא', /Remove emoji/],
] as const)('rejects incompatible PDF password %s', async (password, message) => {
  for (const field of ['userPassword', 'ownerPassword']) {
    await expect(createEncryptedPdf({
      imageBytes: png.buffer, mimeType: 'image/png', pageFit: 'contain',
      userPassword: 'user', ownerPassword: 'owner', [field]: password,
    })).rejects.toThrow(message);
  }
});

it.each(['contain', 'cover', 'actual-size'] as const)('exports a single AES-256 PDF (%s)', async pageFit => {
  const pdf = await createEncryptedPdf({
    imageBytes: png.buffer, mimeType: 'image/png', pageFit,
    userPassword: 'private image', ownerPassword: 'owner secret',
  });
  const text = Buffer.from(pdf).toString('latin1');
  expect(text.startsWith('%PDF-')).toBe(true);
  expect(text).toContain('/Encrypt ');
  expect(text).toContain('/AESV3');
  expect(text).toContain('/Length 256');
  expect(text.match(/\/Type \/Page\b/g)).toHaveLength(1);
  expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
});
