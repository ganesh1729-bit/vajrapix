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
| **Inspector** | Parses EXIF, XMP, IPTC, ICC, raw PNG chunks (`tEXt`/`iTXt`/`zTXt`/`eXIf`/`tIME`/`iCCP`), JPEG markers (`APP1`–`APP15`, `COM`), GPS coordinates, and leaked uncropped EXIF preview thumbnails. Produces a 0–100 privacy risk score with plain-English findings. |
| **Sanitizer** | Re-encodes raw decoded pixels via `OffscreenCanvas` to strip 100% of binary headers. Includes 5 presets (*WhatsApp Doc*, *Public Posting*, *Email Safe*, *Lossless Clean PNG*, *WebP Ultra-Compact*) and custom format/quality/resize controls with verified before/after proof. |
| **Forensics** | Reveals invisible watermarks and faint screen overlays via Bit-Plane slicing (`0–7`), extreme Levels stretching, CLAHE adaptive histogram equalization, RGB/Luminance/Chroma-Difference isolation, and centered 2D Radix-2 FFT log-magnitude spectra. |
| **Watermark** | Renders tiled or anchored visible text watermarks, plus lossless LSB invisible steganography (1-bit or 2-bit density) with optional PBKDF2 + AES-256-GCM passphrase encryption and auto-detected decode + CRC32 integrity verification. |

---

## Tech Stack

- **UI & State:** React 19, TypeScript (strict + `noUncheckedIndexedAccess`), Tailwind CSS v4, Zustand, Lucide React
- **Build & Tooling:** Vite 6, ES Web Workers via Comlink, ESLint 9 flat config, Vitest 3
- **Image & Crypto Core:** Pure TypeScript engine (`src/core/`) with zero React/DOM dependencies (browser `OffscreenCanvas` only for pixel decode/encode and visible overlay drawing), `exifr`, Web Crypto API

---

## Local Setup & Verification

```bash
npm install
npm run dev        # Start local Vite dev server
npm run typecheck  # Strict TypeScript check (tsc --noEmit)
npm run test       # Run pure-core Vitest suite
npm run lint       # Run ESLint 9 flat config checks
npm run build      # Typecheck + production static bundle (dist/)
```

---

## Documentation

- [System Architecture](docs/ARCHITECTURE.md) — Layer boundaries, worker buffer transfer model, and security posture.
- [Product Roadmap](docs/ROADMAP.md) — `v0`–`v5` milestones including the `v1` `.vj` encrypted image container specification draft.
- [Engineering Contract](AGENTS.md) — Non-negotiable privacy, modularity, and verification rules.
