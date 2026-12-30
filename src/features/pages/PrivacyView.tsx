import { CheckCircle2, CircleMinus, ShieldCheck } from 'lucide-react';
import { capabilities } from './capabilities';

export function PrivacyView() {
  return <>
    <section className="terminal space-y-4">
      <div className="flex items-center gap-2 font-semibold tracking-wide text-signal">
        <ShieldCheck size={22} /> 0 BYTES UPLOADED
      </div>
      <h2 className="font-sans text-3xl font-bold tracking-tight text-white sm:text-4xl">Your files stay on this device</h2>
      <p className="max-w-prose text-sm leading-relaxed">Vajrapix processes images locally in your browser.
        Your photos, metadata, passwords and reports stay on this device.</p>
    </section>
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <div className="grid gap-6">
        <section>
          <h2>What the network is used for</h2>
          <p className="max-w-prose">Your browser downloads the app and caches it for offline use.
            When you run an AI tool, it may download model weights from Hugging Face and ONNX Runtime files from jsDelivr.
            Running OCR may download language data.
            Clearing site data can trigger new downloads. External links open sites with their own privacy policies.</p>
        </section>
        <section>
          <h2>Limitations</h2>
          <p className="max-w-prose">Large images can exhaust browser memory. File formats and export quality depend on browser codecs.
            AI classifiers can misidentify both real and generated images. Treat scores as clues and check the source independently.</p>
        </section>
      </div>
      <section>
        <h2>Browser Capabilities</h2>
        <p className="max-w-prose">These checks show which features your browser supports. Some still require permission or compatible hardware.</p>
        <ul className="mt-4">
          {Object.entries(capabilities(window)).map(([label, supported]) =>
            <li key={label} className="flex items-center gap-2 border-t border-border-subtle py-2.5">
              {supported ? <CheckCircle2 size={16} className="shrink-0 text-accent" /> : <CircleMinus size={16} className="shrink-0" />}
              {label}<span className="ml-auto font-mono text-xs text-ink-secondary">{supported ? 'Available' : 'Unavailable'}</span>
            </li>)}
        </ul>
      </section>
    </div>
  </>;
}
