import { CheckCircle2, CircleMinus, ShieldCheck } from 'lucide-react';
import { capabilities } from './capabilities';

export function PrivacyView() {
  return <main className="info-page">
    <section className="terminal space-y-4 sm:p-8">
      <ShieldCheck size={32} className="text-signal" />
      <h2 className="font-sans text-3xl font-bold tracking-tight text-white sm:text-5xl">YOUR FILES STAY HERE</h2>
      <p className="max-w-2xl">Vajrapix reads your files as local ArrayBuffer and Blob objects.
        Web Workers and Canvas process pixels on this device, with WebGPU or WASM for supported tools.
        No photos, metadata, passwords or reports are uploaded.</p>
    </section>
    <section>
      <h2>What the network is used for</h2>
      <p>Your browser downloads the app and caches its static files for offline use.
        When you choose an AI or OCR tool, it may download runtime files and model weights
        from Hugging Face. These downloads are cached in browser storage and may be needed again
        if you clear site data. External links open other sites under their own privacy policies.</p>
    </section>
    <section>
      <h2>Browser Capabilities</h2>
      <p>These checks show available browser APIs and Canvas encoders. Hardware access, permissions and offline readiness can vary.</p>
      <ul className="mt-4 grid gap-x-8 sm:grid-cols-2">
        {Object.entries(capabilities(window)).map(([label, supported]) =>
          <li key={label} className="flex items-center gap-2 border-t border-border-subtle py-3">
            {supported ? <CheckCircle2 size={16} className="text-accent" /> : <CircleMinus size={16} />}
            {label}<span className="ml-auto font-mono text-xs text-ink-muted">{supported ? 'Available' : 'Unavailable'}</span>
          </li>)}
      </ul>
    </section>
    <section><h2>Limitations</h2>
      <p>Large images can exhaust browser memory. File formats and export quality depend on browser codecs.
        AI classifiers can misidentify both real and generated images. Treat scores as clues and check the source independently.</p>
    </section>
  </main>;
}
