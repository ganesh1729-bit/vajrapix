# Vajrapix

**100% client-side, zero-upload image privacy, forensics, steganography, and watermarking studio.**

User images never leave the user's device. All binary parsing, metadata sanitization, forensic analysis, watermarking, and Web Crypto encryption run locally inside your browser using ES Web Workers and a strict `Content-Security-Policy`.

---

## Core Guarantees

- **Zero Network Uploads:** No backend APIs, no analytics, no telemetry, no external image/font/script CDNs.
- **Strict CSP:** `index.html` enforces a restrictive `Content-Security-Policy` blocking external fetches and script origins.
- **Memory Hygiene:** Preview object URLs are revoked whenever replaced, cleared, or unmounted.
- **Standard Cryptography Only:** Uses the native Web Crypto API (`PBKDF2` + `AES-256-GCM`) with unique random salts and IVs per encryption.
- **Independent Clean Proof:** After sanitizing an image, Vajrapix re-parses the output binary from scratch to prove metadata tags, GPS coordinates, leaked thumbnails, and privacy segments were eliminated.

---

## Capabilities (`v0` Foundation)

| Tool | Purpose |
| :--- | :--- |
| **Inspector** | Parses EXIF, XMP, IPTC, ICC, raw PNG chunks (`tEXt`/`iTXt`/`zTXt`/`eXIf`/`tIME`/`iCCP`), JPEG markers (`APP1`–`APP15`, `COM`), GPS coordinates, and leaked uncropped EXIF preview thumbnails. Reports JPEG quantization and sampling, trailing bytes, WebP chunks, RGB histograms and SHA-256. Export reports locally as JSON. |
| **Sanitizer** | Re-encodes raw decoded pixels via `OffscreenCanvas` to discard the original metadata. Includes 5 presets (*WhatsApp Doc*, *Public Posting*, *Email Safe*, *Lossless Clean PNG*, *WebP Ultra-Compact*) and custom format/quality/resize controls with verified before/after proof. |
| **Forensics** | Reveals invisible watermarks and faint screen overlays via Bit-Plane slicing (`0–7`), extreme Levels stretching, CLAHE adaptive histogram equalization, RGB/Luminance/Chroma-Difference isolation, centered FFT spectra and JPEG error level analysis (ELA). |
| **Convert** | Export JPEG, PNG, WebP or a single-size ICO with a live preview and output size. |
| **Watermark** | Renders tiled or anchored text and local image watermarks, plus lossless LSB invisible steganography (1-bit or 2-bit density) with optional PBKDF2 + AES-256-GCM passphrase encryption and auto-detected decode + CRC32 integrity verification. |

---

Share Website sends the page link. Share Photo passes the current file to the device share sheet or copies a PNG to the clipboard. The original can contain private metadata. For hidden messages, send the downloaded PNG as a file to avoid recompression.

## Interpreting results

Camera and editor tags are editable. Encoder matches, filename time offsets and AI markers are clues. ELA displays differences after JPEG recompression. Natural edges and prior processing can also produce bright regions. Clean Proof checks recognized metadata in the output. Review the pixels and filename separately before sharing. Sanitizing a lossless PNG can preserve hidden pixel messages.

Use keys 1–5 to switch tools, 0 to fit the image, and hold Space with the canvas active to compare. The local sample contains a hidden message. Try decoding it under Watermark.

## Tech Stack

- **UI & State:** React 19, TypeScript (strict + `noUncheckedIndexedAccess`), Tailwind CSS v4, Zustand, Lucide React
- **Build & Tooling:** Vite 6, ES Web Workers via Comlink, ESLint 9 flat config, Vitest 3
- **Image & Crypto Core:** Pure TypeScript engine (`src/core/`) with zero React/DOM dependencies (browser `OffscreenCanvas` only for pixel decode/encode and visible overlay drawing), `exifr`, `fast-png`, `fflate`, Web Crypto API

---

## Local Setup & Verification

```bash
npm install
npm run dev        # Start local Vite dev server
npm run typecheck  # Strict TypeScript check (tsc --noEmit)
npm run test       # Run pure-core Vitest suite
npm run test:browser # Node 22.18+ with Edge installed, or set BROWSER_CHANNEL=chrome
npm run lint       # Run ESLint 9 flat config checks
npm run build      # Typecheck + production static bundle (dist/)
```

---

## Documentation

- [System Architecture](docs/ARCHITECTURE.md) — Layer boundaries, worker buffer transfer model, and security posture.
- [Product Roadmap](docs/ROADMAP.md) — `v0`–`v5` milestones including the `v1` `.vj` encrypted image container specification draft.
- [Engineering Contract](AGENTS.md) — Non-negotiable privacy, modularity, and verification rules.
