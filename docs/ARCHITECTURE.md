# Vajrapix Architecture

Vajrapix is a static, zero-backend browser application built around strict isolation between the UI, the Web Worker transport layer, and the pure-TypeScript binary/imaging/crypto core.

## 1. High-Level Data Flow

```text
React UI (src/features/, src/components/)
   │
   ▼
Zustand Workspace Store (src/store/useWorkspaceStore.ts)
   │  (holds active file metadata, original ArrayBuffer, cached inspectResult & rawPixels)
   ▼
Typed Worker Client (src/workers/workerClient.ts — `imageEngine`)
   │  (clones ArrayBuffer / Uint8ClampedArray before Comlink.transfer() so store buffers never detach)
   ▼
Comlink ES Web Worker (src/workers/image.worker.ts)
   │  (executes heavy parsing, pixel math, FFT, crypto off the main thread; transfers fresh outputs back)
   ▼
Pure Core Engine (src/core/)
   ├── binary/     Low-level PNG chunk & JPEG segment scanners + IEEE 802.3 CRC32
   ├── metadata/   exifr wrapper, IFD1 thumbnail extractor, deterministic 0–100 risk scorer
   ├── sanitizer/  OffscreenCanvas pixel re-encode, presets, independent clean-proof verifier
   ├── forensics/  Bit-plane slicing, levels stretch, CLAHE, color/chroma channels, 2D Radix-2 FFT
   └── watermark/  Visible text overlay, framed LSB steganography codec, PBKDF2 + AES-256-GCM crypto
```

## 2. Layer Boundaries

- **`src/types/`** — Shared TypeScript contracts across UI, workers, and core. Zero runtime dependencies.
- **`src/core/`** — Pure TypeScript modules with zero React/DOM imports.
  - Binary, metadata, risk scoring, preset definitions, clean verification, forensics math, LSB codec, and Web Crypto payload encryption run cleanly in pure Node/Vitest without DOM polyfills.
  - Pixel decode/encode (`stripAndExport.ts`) and visible text rendering (`visibleOverlay.ts`) use standard `OffscreenCanvas` / `createImageBitmap`, guarded with explicit runtime errors if unavailable.
- **`src/workers/`** — Single entry point (`imageEngine`) for all heavy work. Feature modules never import core algorithms directly (except `SANITIZE_PRESETS` / `getPresetById` and `import type`).
- **`src/features/` & `src/components/`** — Feature-sliced UI modules consuming `imageEngine` and `useWorkspaceStore`. Features do not import from sibling feature folders.

## 3. Buffer Ownership & Transfer Model

Comlink `Transferable` handoff detaches (zeroes out) the sender's `ArrayBuffer`. To prevent UI state corruption:

1. **Outbound (Main -> Worker):** `workerClient.ts` always clones caller buffers (`buffer.slice(0)` or `new Uint8ClampedArray(pixels.data)`) before calling `Comlink.transfer(...)`. The caller's buffer remains intact for switching tabs, re-running filters, or downloading.
2. **Inbound (Worker -> Main):** Every worker method allocates a fresh buffer (or clones `metadata.thumbnail.bytes`) before transferring ownership back to the main thread for zero-copy receipt.
3. **Cancellation:** `terminateImageWorker()` releases the Comlink proxy and calls `Worker.terminate()`. The next `imageEngine` call lazily spawns a fresh worker instance.

## 4. Cryptography & Binary Framing

### LSB Watermark Frame (`src/core/watermark/lsbCodec.ts`)

Embedded into the RGB least significant bits of fully opaque pixels (`alpha === 255`) so browser premultiplied-alpha handling cannot corrupt hidden bits:

```text
[0..3]   Magic "PVSB" (0x50 0x56 0x53 0x42)
[4]      Version (0x01)
[5]      Flags (bit 0 = AES-256-GCM encrypted, bit 1 = 2-bit density)
[6..9]   Payload byte length (uint32 big-endian)
[10..13] Payload CRC32 checksum (uint32 big-endian)
[14..]   UTF-8 plaintext OR encrypted envelope
```

### Encrypted Payload Envelope (`src/core/watermark/payloadCrypto.ts`)

Uses only Web Crypto API primitives:

```text
[0]      Version (0x01)
[1..16]  Random salt (16 bytes)
[17..28] Random AES-GCM IV (12 bytes)
[29..]   AES-256-GCM ciphertext + 16-byte auth tag
```

Key derivation: `PBKDF2` (`SHA-256`, `210,000` iterations) deriving a non-extractable 256-bit `AES-GCM` key.

## 5. Privacy & CSP Posture

- `index.html` ships a strict `Content-Security-Policy`:
  `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; worker-src 'self' blob:; connect-src 'self' ws: wss:;`
- `ws: wss:` exists solely to permit local Vite HMR WebSockets during development. For static production hosting (Cloudflare Pages / Vercel), deploy matching HTTP response headers with `connect-src 'self'` to disallow WebSocket connections entirely.
- Zero external script, font, image, or analytics origins are allowed.
