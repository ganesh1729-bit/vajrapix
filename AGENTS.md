# agent.md — Vajrapix Engineering Contract, Architecture & Roadmap

You are working on **Vajrapix** (`vajrapix`), a 100% client-side, zero-upload image privacy, forensics, steganography, watermarking, and encrypted container web application.

Read this entire file before writing or modifying any code.

---

## 1. Product Vision & Core Promise
Vajrapix combines everyday image utility with deep privacy forensics and applied cryptography under one verifiable rule: **user images never leave the user's device**.

- **Stack:** React 19, TypeScript (strict), Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), Zustand, Comlink Web Workers, Lucide React, Vitest.
- **Deployment Target:** 100% static frontend bundle (`dist/` via `npm run build`) deployable to Cloudflare Pages or Vercel with zero backend required.
- **Brand & Custom Format Identity:** Project name is **Vajrapix**; the custom encrypted image container introduced in `v1` uses the **`.vj`** extension (`VJIM` magic header).

---

## 2. Non-Negotiable Privacy & Security Rules
1. **ZERO Network Uploads:** Never add `fetch()`, `XMLHttpRequest`, `WebSocket`, analytics, telemetry, or external API calls that transmit user images, filenames, metadata, passphrases, or forensic outputs.
2. **Strict CSP Preservation:** Do NOT weaken the `Content-Security-Policy` meta tag in `index.html`. External image/font/script CDNs are forbidden.
3. **Client-Side Proof:** The UI must uphold and reflect the zero-upload guarantee (e.g., an honest `"0 Bytes Uploaded · Local Only"` indicator in the header).
4. **Memory Hygiene:** Always call `URL.revokeObjectURL()` whenever replacing, clearing, or unmounting image preview URLs to prevent browser RAM leaks on 12MP–48MP photos.
5. **No Custom Crypto Primitives:** Only use Web Crypto API (`AES-256-GCM`, `PBKDF2`, `HKDF`, `X25519`, `SHA-256`) and audited WASM libraries (`hash-wasm` in `v1`). Never reuse an AES-GCM IV/nonce.

---

## 3. Repository Map & Protected Zones

```text
vajrapix/
├── index.html                        # App shell + strict CSP (DO NOT loosen)
├── package.json                      # Dependencies & scripts (v0 locked)
├── tsconfig.json                     # Strict TS (noUncheckedIndexedAccess: true)
├── vite.config.ts                    # Vite + React + Tailwind v4 + ES Worker
├── vitest.config.ts                  # Vitest pure-node test runner
├── README.md                         # Public project documentation
├── agent.md                          # THIS FILE
├── docs/
│   ├── ARCHITECTURE.md               # System data flow documentation
│   └── ROADMAP.md                    # Detailed v0-v5 milestones
├── public/
│   └── favicon.svg                   # Minimalist brand icon (TO BUILD in v0)
├── src/
│   ├── types/                        # [LOCKED CORE] Shared TS interfaces
│   │   ├── image.ts
│   │   ├── metadata.ts
│   │   ├── forensics.ts
│   │   └── watermark.ts
│   ├── core/                         # [LOCKED CORE] Pure TS engine (Zero React/DOM)
│   │   ├── binary/                   # pngChunks.ts, jpegSegments.ts
│   │   ├── metadata/                 # exifParser.ts, thumbnailExtractor.ts, riskScorer.ts
│   │   ├── sanitizer/                # stripAndExport.ts, presets.ts, verifyClean.ts
│   │   ├── forensics/                # bitPlane.ts, contrastStretch.ts, colorChannels.ts, fft2d.ts
│   │   └── watermark/                # visibleOverlay.ts, lsbCodec.ts, payloadCrypto.ts
│   ├── workers/                      # [LOCKED CORE] Comlink Web Worker layer
│   │   ├── image.worker.ts
│   │   └── workerClient.ts           # Main UI entry point: `imageEngine`
│   ├── store/                        # [TO BUILD in v0] Zustand workspace store
│   │   └── useWorkspaceStore.ts
│   ├── components/                   # [TO BUILD in v0] Shared design-system UI
│   │   ├── layout/                   # Navbar.tsx, WorkspaceShell.tsx
│   │   └── common/                   # Dropzone.tsx, CanvasViewport.tsx, PrivacyBadge.tsx,
│   │                                 # EmptyState.tsx, ActionButton.tsx
│   ├── features/                     # [TO BUILD in v0] Feature-sliced tabs
│   │   ├── inspector/                # InspectorView.tsx, RiskSummaryCard.tsx,
│   │   │                             # LeakedThumbnailBox.tsx, MetadataTable.tsx
│   │   ├── sanitizer/                # SanitizerView.tsx, PresetSelector.tsx, CleanProofReport.tsx
│   │   ├── forensics/                # ForensicsView.tsx, FilterControls.tsx, ForensicPresets.tsx
│   │   └── watermark/                # WatermarkView.tsx, VisibleTab.tsx, InvisibleLsbTab.tsx
│   ├── index.css                     # Tailwind v4 tokens (already configured)
│   ├── App.tsx                       # [TO BUILD in v0] Root shell + tab routing + global Dropzone
│   └── main.tsx                      # [TO BUILD in v0] React 19 root mount
└── tests/                            # [TO BUILD in v0] Vitest suite for src/core/
    ├── setup.ts
    ├── fixtures/syntheticImages.ts
    └── core/                         # lsbCodec, bitPlane, fft2d, pngChunks, riskScorer tests
```

### Protected Core Rule (CRITICAL)
- `src/types/`, `src/core/`, and `src/workers/` are **already implemented and pass strict `tsc --noEmit`**.
- **DO NOT** rewrite, delete, or change signatures inside `src/core/`, `src/types/`, or `src/workers/` during UI work unless you uncover a verified bug (in which case, explain the bug clearly and add a regression test).
- **DO NOT** import `src/core/` algorithms directly into React components (except `SANITIZE_PRESETS` / `getPresetById` from `src/core/sanitizer/presets.ts` and `import type` from `src/types/`). All heavy computation MUST go through `imageEngine` in `src/workers/workerClient.ts`.

---

## 4. Exact Core Engine API Contract (`src/workers/workerClient.ts`)

Every UI feature communicates with the Web Worker exclusively via `imageEngine` (which safely clones `ArrayBuffer`s before Comlink Transferable handoff so the React store never gets detached buffers):

```ts
import { imageEngine, terminateImageWorker } from '../workers/workerClient';
import { SANITIZE_PRESETS, getPresetById } from '../core/sanitizer/presets';
```

- `imageEngine.inspectImage(buffer: ArrayBuffer): Promise<{ metadata: ParsedMetadata; risk: PrivacyRiskReport }>`
  - Extracts EXIF/XMP/IPTC/ICC, GPS (`googleMapsUrl`), device, software, timestamps, raw binary chunks (`PNG tEXt/iTXt/eXIf`, `JPEG APP1-APP15/COM`), leaked uncropped EXIF preview thumbnail (`metadata.thumbnail.bytes`), and a 0–100 `risk` report (`level: 'safe' | 'caution' | 'high'`, `findings[]`).
- `imageEngine.sanitizeImage(buffer: ArrayBuffer, options: SanitizeOptions): Promise<{ result: SanitizeResult; proof: CleanProofReport }>`
  - Re-encodes raw pixels to strip 100% of binary metadata, applies optional resize/format/quality, and independently re-parses the output to return a `CleanProofReport` (`isVerifiedClean`, `originalTagCount`, `remainingTagCount`, `removedFields[]`).
- `imageEngine.decodeImageToPixels(buffer: ArrayBuffer): Promise<RawPixelBuffer>`
  - Decodes the active image once into raw RGBA pixels (`{ data: Uint8ClampedArray, width, height }`) for Forensics and Watermark tabs. Cache this in Zustand per active image so switching filters is instant.
- `imageEngine.encodePixelsToImage(pixels: RawPixelBuffer, format: ExportFormat, quality?: number): Promise<ArrayBuffer>`
  - Encodes modified `RawPixelBuffer` back to downloadable PNG/JPEG/WebP bytes. **ALWAYS use `'image/png'` when exporting LSB invisible watermarks.**
- `imageEngine.runForensics(pixels: RawPixelBuffer, params: ForensicParams): Promise<ForensicResult>`
  - Supports 5 modes: `'bitplane'` (bits 0–7, channel `'r'|'g'|'b'|'rgb'`), `'clahe'` (`clipLimit`, `tileGridSize`), `'levels'` (`blackPoint`, `whitePoint`, `gamma`), `'channel'` (`'r'|'g'|'b'|'luminance'|'chroma-diff'`, `invert`), and `'fft'` (centered 2D FFT magnitude spectrum).
- `imageEngine.applyVisibleWatermark(pixels: RawPixelBuffer, opts: VisibleWatermarkOpts): Promise<RawPixelBuffer>`
  - Renders tiled or anchored visible text watermarks (`opacity`, `fontSize`, `color`, `angleDeg`, `position`).
- `imageEngine.getLsbCapacity(pixels: RawPixelBuffer, bitsPerChannel?: 1 | 2): Promise<LsbCapacityInfo>`
  - Computes exact maximum hidden byte capacity on opaque pixels (live meter for UI).
- `imageEngine.encodeLsbWatermark(pixels: RawPixelBuffer, opts: LsbEncodeOpts): Promise<LsbEncodeResult>`
  - Embeds framed UTF-8 text (works on pure `#FFFFFF` white PNGs) with optional PBKDF2 + AES-256-GCM passphrase encryption.
- `imageEngine.decodeLsbWatermark(pixels: RawPixelBuffer, passphrase?: string): Promise<LsbDecodeResult>`
  - Auto-detects 1-bit or 2-bit payloads. Returns `found`, `isEncrypted`, `requiresPassphrase`, `message`, or a clear user-facing `error` (e.g., wrong passphrase or JPEG checksum mismatch).

---

## 5. Active Milestone: `v0` UI, Store & Tests Specification

### Design System & Visual Direction
- **Aesthetic:** Minimalist, clean, high-contrast dark security studio (inspired by pro developer tools). Zero clutter, crisp borders, fast visual feedback.
- **Tailwind CSS v4 Only:** Use the semantic tokens already defined in `src/index.css` (`bg-surface-0`, `bg-surface-1`, `bg-surface-2`, `border-border-subtle`, `text-accent`, `text-warning`, `text-danger`, `font-mono`). Do NOT create `tailwind.config.js` or `postcss.config.js`.
- **Typography:** Clean sans-serif for labels and headings; `font-mono` for byte counts, dimensions, GPS coordinates, hex/chunk offsets, bit planes, and processing times (`durationMs`).
- **Layout (`WorkspaceShell`):**
  - Top `Navbar`: Vajrapix logo/wordmark, 4 tool tabs (**Inspector**, **Sanitizer**, **Forensics**, **Watermark**), active file pill + `"Load New / Clear"` button, and a subtle emerald `"0 Bytes Uploaded · Local"` badge.
  - Responsive 2-column workspace: **Left (~60–65%)** interactive `CanvasViewport` with zoom/pan/fit controls and optional Before/After comparison slider; **Right (~35–40%)** active tool panel. Collapses cleanly into stacked layout on smaller viewports.

### Global UX Essentials (Make It Effortless)
1. **Single Shared Session (`useWorkspaceStore.ts`):** Dropping or pasting an image loads it once (`file`, `name`, `mimeType`, `originalBuffer`, `previewUrl`, `dimensions`, cached `inspectResult`, cached `rawPixels`, and active `processedPixels`/`processedUrl`). Users can switch seamlessly across all 4 tabs without re-uploading.
2. **Global Clipboard Paste (`Ctrl+V` / `Cmd+V`):** Users must be able to paste a screenshot straight from their clipboard anywhere on the page and jump immediately into inspection or forensics.
3. **Built-in Demo Sample (`EmptyState.tsx`):** Provide a one-click **"Try Sample Leaky Image"** button that programmatically generates a synthetic test PNG/JPEG in-memory containing sample metadata/hidden watermark so first-time users can test every feature instantly without hunting for a file.
4. **Non-Blocking Feedback:** Every worker call must display clean loading states, handle corrupted/unsupported files gracefully (clear inline error banner, never a white screen crash), and support cancelling/resetting via `terminateImageWorker()`.

### Tab-by-Tab `v0` Functional Requirements
- **Tab 1 — Inspector (`src/features/inspector/`):**
  - Auto-runs `inspectImage()` when a file loads.
  - `RiskSummaryCard`: Visual risk score (`0–100`), color-coded `PrivacyBadge`, summary sentence, quick-glance highlights (GPS + clickable Google Maps link, Device, Capture Date, Software), and a direct **"Sanitize This Image →"** CTA button that switches to Tab 2.
  - `LeakedThumbnailBox`: Prominently renders the hidden EXIF thumbnail (if present) with an explanation that uncropped previews can leak sensitive areas.
  - `MetadataTable`: Searchable, category-filterable (`All`, `Device`, `Location`, `Date/Time`, `Software`, `Camera`, `Binary Chunks`) table with sensitive rows badged and a **"Copy JSON"** button.
- **Tab 2 — Sanitizer (`src/features/sanitizer/`):**
  - `PresetSelector`: One-click cards for all 5 `SANITIZE_PRESETS` (*WhatsApp Doc*, *Public Posting*, *Email Safe*, *Lossless Clean PNG*, *WebP Ultra-Compact*) plus an expandable **Custom Export** accordion (Format, Quality slider, Max Width/Height resize, aspect ratio lock, JPEG background color).
  - Runs `sanitizeImage()` and displays `CleanProofReport`: bold Before vs. After metric (e.g., `47 tags → 0 tags`), `Verified Clean` emerald badge, list of removed fields, file size savings (`savingsPercent`), and one-click **Download Clean Image** (`<originalName>_clean.<ext>`).
- **Tab 3 — Forensics (`src/features/forensics/`):**
  - `ForensicPresets`: One-click quick-scan buttons tailored to real-world use cases:
    - *"Corporate App Watermark (Bit 0)"* → `bitplane`, bit `0`, channel `rgb`
    - *"Low-Opacity White BG (Levels 250–255)"* → `levels`, blackPoint `250`, whitePoint `255`, gamma `1.0`
    - *"Mixed BG Watermark (CLAHE Extreme)"* → `clahe`, clipLimit `35`, tileGridSize `8`
    - *"Frequency Blind Mark (2D FFT)"* → `fft`, channel `luminance`, boost `1.4`
  - `FilterControls`: Full manual sliders/toggles for all 5 forensic modes (`bitplane`, `levels`, `clahe`, `channel`, `fft`), live `durationMs` readout, reset to original, and **Export Forensic Snapshot** (PNG download).
  - Debounce rapid slider drags (e.g., 100–150ms) so the worker never queues stale frames.
- **Tab 4 — Watermark (`src/features/watermark/`):**
  - Sub-tab A (`VisibleTab`): Text input, position selector (`tiled`, `center`, corners), opacity, font size, rotation angle, color picker, live preview via `applyVisibleWatermark()`, and export (PNG/JPG/WebP).
  - Sub-tab B (`InvisibleLsbTab`):
    - **Encode mode:** Message textarea, optional AES-256-GCM passphrase input, 1-bit vs 2-bit density toggle, live capacity progress bar from `getLsbCapacity()`, clear note explaining that **lossless PNG export is required** (JPEG/WhatsApp compression destroys LSB bits), and **Embed & Download PNG** button.
    - **Decode mode:** Auto-scans active image on click via `decodeLsbWatermark()`; if `requiresPassphrase` is true, prompts for passphrase and retries; displays decoded secret text with a **Copy** button or clear integrity error message.

### `v0` Automated Test Suite (`tests/`)
Implement fast pure-core tests in Vitest covering:
- `tests/fixtures/syntheticImages.ts`: In-memory helpers generating pure white `#FFFFFF` pixel buffers, pixels with ±1 LSB watermark shifts, synthetic valid PNGs with `tEXt` chunks, and mock `ParsedMetadata`.
- `tests/core/pngChunks.test.ts`: Valid CRC32, tampered CRC detection, privacy chunk flagging (`tEXt`, `iTXt`, `eXIf`).
- `tests/core/riskScorer.test.ts`: High-risk GPS + thumbnail scoring, caution device-only scoring, clean zero-tag scoring.
- `tests/core/bitPlane.test.ts`: Verifies ±1 shift on `#FFFFFF` pixels becomes high-contrast `0` vs `255` on Bit 0.
- `tests/core/fft2d.test.ts`: 1D FFT invertibility/Parseval energy check + 2D centered spectrum symmetry and dimensions.
- `tests/core/lsbCodec.test.ts`: Round-trip encode/decode on pure `#FFFFFF` image (ASCII + Unicode), AES-GCM passphrase success & wrong-passphrase rejection, 1-bit & 2-bit modes, and corruption checksum detection.

---

## 6. Strict Coding & Modularity Rules
- **Feature Isolation:** Modules inside `src/features/<name>/` may import from `src/workers/workerClient.ts`, `src/store/`, `src/components/`, `src/types/`, and `src/core/sanitizer/presets.ts`. They MUST NOT import from other feature folders.
- **File Size Discipline:** Keep components and helpers focused and under ~250 lines each. Split sub-panels into dedicated files inside the same folder.
- **Strict TypeScript:** Zero `any`, zero `@ts-ignore`, zero unused variables. Respect `noUncheckedIndexedAccess: true`.
- **Clean Error Handling:** Wrap worker calls in `try/catch` and present actionable plain-English errors to the user.

---

## 7. Full Product Roadmap (`v1` → `v5`) — Strategic Context Only

> **SCOPE GUARDRAIL:** The current active milestone is **`v0` ONLY**. Do NOT install `v1–v5` packages or build `v1–v5` features until `v0` is merged and the user explicitly instructs moving to the next milestone. Design `v0` UI navigation and state cleanly so future tabs slot in without refactoring.

### `v1` — The `.vj` Encrypted Image Format & Biometric Vault
- **Custom Binary Container (`.vj` v1.0):**
  - Layout: `4B Magic ("VJIM")` | `1B Version` | `1B Lock Flags (Password / WebAuthn PRF / X25519 Recipient / Expiry)` | `2B Header JSON Length` | `NB Auth Metadata (Argon2id params/salt, WebAuthn Cred ID + PRF salt, optional ephemeral X25519 pubkey)` | `12B AES-256-GCM IV` | `MB Encrypted Payload (MIME + Pixels + Optional Hidden Note)` | `16B GCM Auth Tag`.
- **Password & Biometric Locks:**
  - `hash-wasm` Argon2id password key derivation + Web Crypto `AES-256-GCM`.
  - **WebAuthn PRF Extension:** Passwordless Fingerprint / FaceID / Windows Hello unlock for Personal Vault, plus deterministic X25519 keypair derivation so users can exchange a Share-ID and lock `.vj` files specifically for a recipient's biometrics (automatic password fallback where PRF is unsupported).
- **Zero-Friction Adoption Fallbacks:**
  - **Stealth Polyglot `.vj.png`:** Valid PNG showing a sleek *"Locked with Vajrapix"* graphic with the encrypted `.vj` payload tucked inside a custom PNG chunk (`vjVA`).
  - **Self-Decrypting `.html`:** Tiny offline HTML viewer (~5 KB overhead) with embedded AES-256-GCM ciphertext and password prompt.
  - **Encrypted `.pdf`:** Native OS-supported password-protected PDF via `pdf-lib` + `qpdf-wasm`.
- **Offline PWA + OS File Handling:** `vite-plugin-pwa` + File Handling API so double-clicking `.vj` files opens directly in Vajrapix offline.

### `v2` — Deep Forensics, True Redaction & Batch Pipelines
- **True Irreversible Redaction Tool:** Manual box/brush redaction overwriting pixels permanently with solid color or cryptographic noise (defeating Depix de-blur/mosaic reversal attacks).
- **Error Level Analysis (ELA):** JPEG fixed-quality re-compression delta heatmap to spot edited receipts, spliced text, or cloned regions.
- **Spatial Watermark Scrubber:** Neutralizes unknown low-opacity corporate screen overlays via LSB zeroing + imperceptible micro-noise/quantization (with transparent caveat regarding frequency-domain marks).
- **WebGL2 Fragment Shaders:** Optional 60 FPS GPU acceleration for interactive forensic filters.
- **Batch Processing Queue:** Drag-and-drop 50+ images to sanitize, convert, resize, or watermark simultaneously with client-side ZIP export (`jszip`).

### `v3` — On-Device Local AI (WebGPU + WASM Fallback)
- **Zero-Install Local Inference:** Lazy-loaded quantized `.onnx` models via `onnxruntime-web` and `@huggingface/transformers` v4 running on WebGPU (automatic WASM CPU fallback), permanently cached in IndexedDB after first opt-in download. Never downloaded on initial page load.
- **Auto-PII Scanner & One-Click Redaction:**
  - Local Face Detection (YuNet/BlazeFace ONNX, ~2 MB), Local OCR (`tesseract.js` or PaddleOCR ONNX), QR code detection (`jsQR`), and Regex scanning for phone numbers, emails, Aadhaar/PAN, SSN, card numbers, and OTPs—connected directly to the `v2` irreversible redaction engine.
- **Ultra-Robust Neural Watermarking (JPEG/WhatsApp-Proof):**
  - Open-source **Adobe TrustMark ONNX** (encoder + decoder in a dedicated AI Web Worker) embedding 100-bit BCH error-corrected IDs that survive heavy JPEG compression, cropping, and social media re-uploads. Automatically falls back to lossless LSB mode on flat/blank images.

### `v4` — Content Provenance & Open `.vj` Ecosystem
- **C2PA Content Credentials Inspector:** Offline client-side verification of cryptographic provenance, AI-generation tags, edit history, and signing certificates (`@contentauth/c2pa-web`).
- **Open Standard & Tooling:** Publish formal `docs/VJ_FORMAT_SPEC.md` and a standalone open-source `vj-codec` npm/CLI package so third-party viewers and scripts can decode `.vj` files independently.

### `v5` — Experimental & Optional Power Tier
- **Experimental Anti-AI Style Cloaking:** Desktop-WebGPU-only experimental adversarial perturbation layer for artists/photographers (with honest academic disclosures about perturbation limits).
- **Optional Trusted Signing Microservice:** Strictly optional standalone Python/FastAPI worker solely for CA-backed trusted C2PA signing (never required for any local privacy, forensics, or `.vj` vault feature).

---

## 8. Git Workflow & Required Verification
- Active UI development happens on branch `feat/ui-v0`; `main` holds the clean verified baseline.
- Before marking ANY task complete, run and confirm **0 errors** across all three commands:
  ```bash
  npm run typecheck
  npm run test
  npm run build
  ```
