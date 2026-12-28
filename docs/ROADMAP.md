# Vajrapix Product Roadmap (`v0` – `v5`)

> **Active milestone:** `v0` (Core foundation + single-page privacy/forensics/watermarking UI).  
> Do not install `v1`–`v5` dependencies or build future features until `v0` is verified and merged.

---

## `v0` — Zero-Upload Foundation & Core Studio *(Active)*

- [x] Strict TypeScript contracts (`src/types/`)
- [x] Pure-core binary scanners (`pngChunks.ts`, `jpegSegments.ts`)
- [x] Metadata parser, thumbnail extractor, and deterministic 0–100 risk scorer
- [x] Pixel-re-encode sanitizer, 5 platform presets, and independent clean-proof verifier
- [x] Forensics engine (bit-plane, levels stretch, CLAHE, color/chroma channels, 2D Radix-2 FFT)
- [x] Watermark engine (visible overlay, framed 1-bit/2-bit LSB codec, PBKDF2 + AES-256-GCM crypto)
- [x] Comlink ES Web Worker with clone-before-transfer buffer safety
- [x] ESLint 9 flat config, Vitest 3 configuration, and comprehensive pure-core test suite
- [ ] Shared Zustand workspace store (`src/store/useWorkspaceStore.ts`)
- [ ] Design-system layout & common primitives (`src/components/`)
- [ ] Feature-sliced tabs: Inspector, Sanitizer, Forensics, Watermark (`src/features/`)
- [ ] Production build check (`npm run build`) and visual verification

---

## `v1` — The `.vj` Encrypted Image Container & Biometric Vault

- **Custom `.vj` Binary Format (v1.0 Draft):**
  ```text
  4B Magic ("VJIM")
  1B Version (0x01)
  1B Lock Flags (bit 0: Password, bit 1: WebAuthn PRF, bit 2: X25519 Recipient, bit 3: Expiry)
  2B Header JSON Length (uint16 big-endian)
  NB Auth Metadata JSON (Argon2id params/salt, WebAuthn cred ID + PRF salt, optional ephemeral X25519 pubkey)
  12B AES-256-GCM IV
  MB Encrypted Payload (MIME type + raw image bytes + optional hidden note)
  16B AES-GCM Auth Tag
  ```
- Password KDF upgrade via audited WASM `hash-wasm` (Argon2id) + Web Crypto `AES-256-GCM`.
- Passwordless biometric unlock using WebAuthn PRF extension (with automatic password fallback where unsupported) plus deterministic X25519 recipient Share-ID sealing.
- Zero-friction delivery fallbacks:
  - Stealth polyglot `.vj.png` (valid PNG preview carrying encrypted `.vj` bytes inside a custom `vjVA` chunk)
  - Self-decrypting offline `.html` viewer (~5 KB overhead)
  - Native password-protected `.pdf` export (`pdf-lib` + `qpdf-wasm`)
- Offline PWA (`vite-plugin-pwa`) with OS File Handling API integration for `.vj` files.

---

## `v2` — Deep Forensics, True Redaction & Batch Pipelines

- True irreversible pixel redaction (solid fill or cryptographic noise, defeating Depix reversal attacks).
- Error Level Analysis (ELA) JPEG re-compression delta heatmaps.
- Spatial watermark scrubber (LSB zeroing + micro-quantization with honest disclosure on frequency-domain marks).
- Optional WebGL2 fragment shader acceleration for 60 FPS interactive forensic previews.
- Batch processing queue (50+ files) with client-side ZIP export (`jszip`).

---

## `v3` — On-Device Local AI (WebGPU + WASM Fallback)

- Opt-in, lazy-loaded quantized `.onnx` models via `onnxruntime-web` / `@huggingface/transformers` v4, cached in IndexedDB.
- Auto-PII scanner (face detection, OCR, QR codes, phone/email/ID/card/OTP regex) wired directly into irreversible redaction.
- Robust neural watermarking (Adobe TrustMark ONNX in a dedicated AI worker) surviving JPEG compression and social media re-uploads, falling back to LSB on flat images.

---

## `v4` — Content Provenance & Open `.vj` Ecosystem

- Offline C2PA Content Credentials inspector (`@contentauth/c2pa-web`).
- Published formal format specification (`docs/VJ_FORMAT_SPEC.md`) and standalone `vj-codec` npm/CLI package.

---

## `v5` — Experimental & Optional Power Tier

- Experimental desktop-WebGPU anti-AI style cloaking with transparent disclosures on adversarial perturbation limits.
- Strictly optional standalone Python/FastAPI microservice solely for CA-backed trusted C2PA signing.
