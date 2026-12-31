# Vajrapix privacy engineering

Vajrapix processes your files in this browser. The app sends 0 bytes of photo data, filenames, metadata, passwords or results to a processing service.

## Static hosting and network boundaries

Cloudflare Workers serves the static dist directory with a single-page fallback (wrangler.jsonc). There is no application server, upload endpoint, account system, database, analytics SDK or tracker. Without an upload there is no server copy of your photo to leak. This assumes the delivered code and browser are trustworthy.

Opening the site requests app files, local fonts and examples from its own origin. The host can see IP addresses and requested paths. No third-party requests are needed on load. Running optional AI or OCR can contact providers that see the connection and requested model. A custom model ID becomes part of the download URL.

Sharing, copying and downloading move data outside the workspace at your request. Review the destination first. Following an external map link can disclose coordinates to the map provider.

## TypeScript, workers and browser safeguards

Strict TypeScript and noUncheckedIndexedAccess make missing fields explicit during development. At runtime, parsers use Uint8Array views, DataView reads and length checks to walk JPEG segments such as APP1 (EXIF) and DQT (quantization tables), and PNG chunks. A declared length is not evidence that bytes exist. Malformed input can still fail and large images can exhaust memory.

The browser sandbox limits access to device files. Dedicated Web Workers keep decoding, analysis and model inference off the UI thread. Workers share the site origin and can receive image bytes. Thread separation alone does not prevent network access.

The document CSP in index.html sets connect-src 'none', restricts images to self, blob and data, limits workers to self and blob, and blocks objects, base URLs and form submissions. It blocks inline scripts and allows local WASM compilation. The AI worker has a separate response policy in public/_headers. Its model request wrapper accepts bodyless GET and HEAD, omits credentials and referrers, and limits destinations to Hugging Face and its allowed delivery hosts. A separate download worker can request a direct HTTPS model URL you supply. It receives no images, omits credentials and referrers, rejects IP literals and localhost, and refuses redirects. A domain can still resolve to a private address. Only import trusted models.

## Image exports and offline reports

Format | What gets written | What to check
--- | --- | ---
JPEG | Canvas encodes a fresh, compact, lossy image. | Transparency is flattened. Check text edges.
PNG | Lossless pixel export preserves transparency. | Visible faces, plates and screen text need redaction.
WebP | Browser encoding trades size against fidelity. | Check codec support and preview at full size.
ICO | A new icon directory wraps one resized PNG frame. | Check small details at icon size.
Invisible watermark | Exact PNG encoding preserves low RGB bits in opaque pixels. | JPEG, resizing and chat compression can destroy the message. Hiding text alone provides no confidentiality.
Case report .json | File details, metadata summary, available findings and SHA-256 digests. | The digest helps compare evidence. It cannot authenticate the author.
Case report .html | Escaped evidence and an optional embedded JPEG preview. No external scripts or resources. The print button runs inline. | Both reports are plaintext and may identify the source.

Sanitizer draws decoded pixels onto a fresh canvas. It skips the original EXIF, GPS, XMP, ICC profile, embedded thumbnail and bytes after the image. Encoders can write their own format fields. Review the independent output scan and the filename. Removing tags cannot hide a street sign or guarantee removal of information encoded in pixels.

## Encrypted Vault and public fields

Native .vj files use a random 32-byte data key and Web Crypto AES-256-GCM with a fresh 12-byte IV and 16-byte authentication tag. The VJIM prefix and JSON header are authenticated as additional data. Encryption covers the image bytes, original filename, dimensions, MIME type, creation time and sanitization flag. Enable sanitization before locking if recipients should not recover embedded metadata.

Each unlock method wraps the same data key with AES-GCM and an independent random 12-byte IV. Any configured slot can unlock the file. The public header reveals version, flags, slot parameters, salts, wrapped keys and relevant identifiers. File length remains observable.

Method | Implementation | Visible information or limit
--- | --- | ---
Passphrase | hash-wasm Argon2id uses a fresh 16-byte salt, one lane and a 32-byte result. Interactive uses 64 MiB and 3 passes. Paranoid uses 256 MiB and 4 passes. | Salt and cost settings are public. Choose a long unique passphrase.
WebAuthn PRF | A compatible authenticator derives 32 bytes using a random 32-byte PRF salt. | Credential ID and salt are public. The app receives PRF output. Biometric images stay with the authenticator.
X25519 | An ephemeral key and the recipient public key establish a secret. HKDF-SHA-256 derives the wrapping key using the recipient fingerprint as salt. | The ephemeral public key and recipient fingerprint are visible.
.vj.png | A visible branded, blurred or custom PNG cover precedes the encrypted .vj bytes after IEND. | A blur can reveal shapes and colors. Re-encoding can discard the entire vault.
Standalone HTML Vault | The exported viewer embeds a password-protected .vj and local Argon2id code. Browser Web Crypto decrypts offline. | Open trusted viewers only. The viewer code is readable.
Encrypted PDF | PDFKit uses PDF 1.7 extension 3 AES-256 with the supplied opening password and a generated owner password. | PDF structure is visible. This format uses PDF password security, separate from VJIM slots.

## Library and runtime audit

Component | Local role | Loading and network
--- | --- | ---
React, react-dom, Zustand, lucide-react | Render controls, icons and in-memory workspace state. | Bundled app and lazy views from this site.
@fontsource/plus-jakarta-sans, jetbrains-mono, caveat | UI, technical readouts and marker notes. | Local font files, no font CDN.
TypeScript, Vite, @vitejs/plugin-react, Tailwind CSS and @tailwindcss/vite | Compile and style the static app. | Build tools require no browser build service.
vite-plugin-pwa and Workbox | Service worker caches the app shell. | Same-origin install and update checks. Heavy runtimes and demo videos are excluded from precache.
Comlink, Web Workers and OffscreenCanvas | Transfer work to local threads and encode pixels. | Worker scripts load from the app as needed.
exifr and binary parsers | Read metadata and file structure without an inspection API. | Bundled with local processing code.
fast-png and fflate | Encode precise PNG pixels, inflate fields and package ZIP files. | Local code, no conversion endpoint.
SVG and Canvas | Draw the evidence graph, map and image views. | Bundled geometry and browser drawing APIs. Three.js is not installed.
@huggingface/transformers and ONNX Runtime Web | Run classification, relative depth and object detection on WebGPU or WASM. | Optional runs can download configs and weights from Hugging Face. Runtime files are bundled locally. Inference stays local.
Tesseract.js and tesseract.js-core | Recognize English text on device. | OCR loads a local worker and core on demand. Missing English language data downloads from jsDelivr.
@contentauth/c2pa-web | Check embedded signatures and asset hashes offline. | Local WASM on demand with verifyTrust: false, remoteManifestFetch: false and ocspFetch: false. No remote trust, manifest or revocation lookup.
Web Crypto, WebAuthn and hash-wasm | Derive keys, encrypt and authenticate locally. | Browser APIs and bundled Argon2id WASM. No key service.
PDFKit | Create password-protected PDFs locally. | Dynamically imported for PDF export.

A valid credential binds bytes to a claim. It does not establish factual accuracy or signer trust here. AI scores can misclassify real and generated images. Uncached tools may need a connection on first use.

## Memory, preferences and cache

RAM holds the current image, layers, decoded pixels, previews and results. Clear images releases workspace references. Close the tab to end the session. Browser garbage collection is asynchronous. Free GPU Memory releases loaded pipelines separately.

localStorage remembers preferences, recent and favorite tools, model selections and custom repository IDs. Settings can reset workspace preferences. The app does not save your image session in localStorage.

Cache Storage holds app assets and downloaded model files. IndexedDB holds custom ONNX models, their preprocessing settings and Tesseract English data. AI Models offers Delete Cache and Clear All Cached Models for the current catalog. To remove all site data, including old cache entries, offline assets and preferences, use the browser’s site settings. This leaves downloaded files and clipboard copies alone.

## Verify in DevTools

Open Network in a clean browser profile. Reload and check the domains. On localhost, use the filter -domain:localhost to isolate other hosts. On a deployed site replace localhost with the actual hostname.

Remove the filter to include same-origin traffic. Clear the log, open a photo, inspect it and sanitize a copy. Check methods, URLs, query strings and request payloads. Lazy app chunks can appear. Look for any outgoing image bytes or identifiers, even on GET requests.

Run an optional model separately to see its downloads. After the required assets are cached, switch Network to Offline and repeat the image workflow. This checks only the operations you exercised.
