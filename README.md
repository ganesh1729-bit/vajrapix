# Vajrapix

Inspect a photo’s origins, remove private details, and lock the original in an encrypted vault, all in your browser.

[Open Vajrapix](https://vajrapix.agarwalganeshjindal825.workers.dev)

<img src="./public/social.png" width="100%" alt="Vajrapix — Inspect, verify, and lock any photo locally. Zero uploads. No account. Every pixel stays on your device." />

## How it works

1. **Open a photo.** Drop a file, paste a screenshot, or try a sample.
2. **Investigate.** Start with Inspector, then use the Guided Forensics Lab to examine anything unusual. Browser workers process the image in memory, using WebAssembly where needed.
3. **Prepare a copy.** Sanitize metadata, redact visible details, or encrypt the original. Check the preview and the output scan before sharing.
4. **Export.** Save a clean photo, a `.vj` vault, or an offline forensic case report.

## Feature overview through v4.1

### Inspect the evidence

**Inspector** reads EXIF, GPS, XMP, IPTC, color profiles, embedded thumbnails, and binary structure. Check the thumbnail for details cropped out of the main image. The **Obsidian Evidence Graph** connects device, optics, location, software, and encoding clues with available AI and credential findings.

**Cryptographic C2PA verification** checks embedded Content Credential signatures and their binding to the file using local WASM. Remote manifests, signer trust checks, and revocation lookups are disabled. A valid signature alone cannot establish whether the scene is genuine.

### Guided Forensics Lab

Start with **Auto-Triage** to choose what to examine. Compare several signals before drawing conclusions. Resizing, compression, and ordinary edits can all leave traces.

| Question | Tools |
| --- | --- |
| Was an area copied or changed? | **Clone Detector** looks for repeated regions. **EXIF Thumbnail Diff** compares the embedded preview with the main photo. |
| Does compression vary across the frame? | **JPEG Ghost** and **Error Level Analysis (ELA)** reveal recompression differences. **DQT** shows JPEG quantization tables. |
| Are there unusual textures or repeating patterns? | **Noise Residual** isolates fine detail, **FFT** reveals spatial frequencies, and **Bit-Plane** exposes individual channel bits. |
| How does the scene fit together? | **AI Depth & Distance** estimates relative depth and uses a reference object for approximate distances. |
| What changed between two images? | Use **A/B Diff** to highlight differences and the **Magnifier Loupe** to examine pixels. The loupe targets 60 fps on capable devices. |

### Local browser AI detection

Choose a classifier in **AI Models**. Inference runs locally with WebGPU or WASM. Treat scores as leads, especially with cropped, stylized, or heavily compressed images.

| Detector | Best use | Model license |
| --- | --- | --- |
| CommunityForensics ViT-384 (default) | General checks across image generators | MIT |
| SMOGY Swin | A second opinion on art and newer generators | CC BY-NC 4.0, non-commercial only |
| Deepfake Face v2 | Close portraits with a prominent face | Apache-2.0 |

### Prepare and protect files

- **Sanitizer & Auto-PII Redaction** re-encodes pixels and scans the export for remaining metadata. YOLOS Tiny suggests people to cover. Tesseract English OCR flags potentially sensitive text. Review the boxes and cover missed details manually.
- **Watermarking** adds visible text or logos, or embeds a hidden message in low-order pixel bits with optional passphrase encryption. Keep the lossless PNG. Resizing and JPEG compression can destroy the message.
- **Batch Converter** converts, compresses, or locks multiple files locally and packages results as a ZIP. ZIP filenames remain visible even when the files inside are encrypted.
- **Encrypted Vaults** protect image bytes and file details with AES-256-GCM. Unlock a native `.vj` file using an Argon2id-derived passphrase key, a compatible WebAuthn PRF authenticator, or an X25519 recipient key. Other exports include a `.vj.png` cover, a standalone HTML vault, and a password-protected PDF. Send covered PNGs as files because image recompression can discard the vault.
- **Offline Case Reports** export findings and SHA-256 digests as JSON or printable HTML with an optional preview. Both formats are plaintext and can contain sensitive evidence.

## Privacy and architecture

Vajrapix is a static app with no upload endpoint, account system, or analytics. Photos, filenames, metadata, passphrases, and results stay in the browser during processing. The document CSP sets `connect-src 'none'`. The workspace holds images in RAM. Preferences and cached assets can persist across sessions.

Optional AI and OCR workers may download models, runtime files, or language data on first use. Providers can see the request and your IP address. Opening an external map can disclose coordinates. See [Privacy engineering](./docs/PRIVACY.md) for network boundaries, storage details, and a DevTools verification walkthrough.

## Tech stack and local development

React 19, strict TypeScript, Zustand, and Tailwind CSS v4 power the interface. Comlink connects it to Web Workers and OffscreenCanvas. Vite 6 and vite-plugin-pwa build a static app in `dist/`.

Use a current browser with Web Workers, OffscreenCanvas, WebAssembly, and Web Crypto over HTTPS or localhost. WebGPU is optional. Passkey unlock requires WebAuthn PRF support. Load the tools you need before working offline.

Use Node.js 22.18+ and npm. From the repository root, run

```sh
npm ci
npm run dev
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run typecheck` | Check TypeScript without emitting files |
| `npm run test` / `npm run test:watch` | Run Vitest once or watch for changes |
| `npm run test:browser` | Exercise the app with Playwright Core and installed Edge, or set `BROWSER_CHANNEL=chrome` |
| `npm run lint` | Run ESLint |
| `npm run build` | Typecheck and build the production bundle |
| `npm run preview` | Serve the production build locally |
| `npm run record-demos` | Record WebM demos from the build with a Chromium browser and FFmpeg |

The [editable social poster](./public/social.svg) renders to `public/social.png` at 1200×630. Keep the PNG under 250 KB when updating it.

## License and credits

This repository does not specify a project license. Third-party libraries, fonts, and models retain their own licenses. See the [dependency list](./package.json) and [model registry](./src/core/ai/modelRegistry.ts).

Thanks to the maintainers of exifr, fast-png, fflate, hash-wasm, PDFKit, the Content Authenticity Initiative’s C2PA tools, Transformers.js, ONNX Runtime, Tesseract.js, and Lucide. Fontsource supplies Plus Jakarta Sans, JetBrains Mono, and Caveat.
