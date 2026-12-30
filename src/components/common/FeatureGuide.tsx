import { Share2 } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { copyTextToClipboard } from '../../utils/format';
import { ActionButton } from './ActionButton';

const tools = [
  ['Inspector', 'Photo', 'Scan', 'EXIF / DQT / GPS', 'Check photo clues with AI Detection.', 'Trace the file journey in Graph & Map.'],
  ['Sanitizer', '5 tags', 'Strip', '0 tags verified', 'Review Auto-PII boxes and redact pixels.', 'Check Clean Proof and download the image.'],
  ['Forensics', 'Pixels', 'Bit 0 / ELA', 'Hidden detail', 'Explore filters and AI Depth.', 'Compare depth or measure distance.'],
  ['Watermark', 'Photo', 'Logo / bits', 'Marked PNG', 'Add text, a logo or a hidden message.', 'Save as PNG to preserve hidden bits.'],
  ['Convert', '.jpg', 'Re-encode', '.png .webp .ico', 'Convert or compress to a target size.', 'Drop multiple images for a Batch ZIP.'],
  ['Vault', 'Photo', 'Lock', '.vj / PNG / HTML / PDF', 'Choose protection and download the locked file.', 'Drop a .vj or .vj.png here to unlock it.'],
] as const;

function Diagram({ tool }: { tool: typeof tools[number] }) {
  const [title, input, action, output] = tool;
  return (
    <svg viewBox="0 0 304 80" role="img" aria-label={[input, action, output].join(' → ')}
      className="w-full max-w-80 font-mono text-[11px]">
      <rect x="2" y="8" width="58" height="62" rx="5" className="fill-surface-2 stroke-border-ink" />
      <g fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="15" y="16" width="32" height="26" rx="2" />
        <circle cx="24" cy="24" r="3" />
        <path d="M15 39l10-8 6 5 7-10 9 10" />
        <path d="M67 43h81m-8-7 8 7-8 7" />
      </g>
      <text x="31" y="61" textAnchor="middle" fill="currentColor">{input}</text>
      <text x="107" y="31" textAnchor="middle" fill="currentColor">{action}</text>
      <rect x="156" y="8" width="146" height="62" rx="5" className="fill-matrix" />
      <g className="stroke-signal" strokeWidth="2" fill="none">
        {title === 'Inspector' && <path d="M215 19h-6v15h6m27-15h6v15h-6m5-6h14m-14-5h8" />}
        {title === 'Sanitizer' && <path d="M218 26l7 7 14-15" />}
        {title === 'Forensics' && <path strokeWidth="5" d="M211 34v-6m9 6V18m9 16V24m9 10V14m9 20V22" />}
        {title === 'Watermark' && <path d="M229 16l12 4v6q-1 8-12 12-11-4-12-12v-6zM224 26l4 4 7-8" />}
        {title === 'Vault' && <path d="M218 25h22v15h-22zM223 25v-5a6 6 0 0 1 12 0v5m-6 5v5" />}
        {title === 'Convert' && <path d="M209 18h10v14h-10zm15 0h10v14h-10zm15 0h10v14h-10z" />}
      </g>
      <text x="229" y="56" textAnchor="middle" className="fill-value">{output}</text>
    </svg>
  );
}

async function shareSite() {
  const url = window.location.href;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'vajrapix',
        text: 'Offline-first local image forensics, privacy sanitizer & format converter.', url });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
  }
  const ok = await copyTextToClipboard(url);
  useWorkspaceStore.getState().showToast(ok ? 'Website link copied' : 'Copy the link from your address bar.',
    ok ? 'success' : 'info');
}

export function FeatureGuide() {
  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight">How Vajrapix Works</h2>
        <ActionButton icon={<Share2 size={16} />} onClick={shareSite}>
          Share Website{typeof navigator.share !== 'function' && ' · Copy Link'}
        </ActionButton>
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((tool, i) => (
          <article key={tool[0]} className="rounded-panel border border-border-subtle bg-surface-1 p-4">
            <h3 className="font-bold"><span className="mr-2 font-mono text-sm text-ink-secondary">0{i+1}</span>{tool[0]}</h3>
            <Diagram tool={tool} />
            <ol aria-label="How to use" className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-secondary">
              <li>{tool[4]}</li><li>{tool[5]}</li>
            </ol>
          </article>
        ))}
      </div>
      <footer className="mt-8 border-t border-border-subtle pt-4 text-center text-sm text-ink-secondary">
        Built by <a className="inline-flex min-h-11 items-center underline underline-offset-4" href="https://x.com/GaneshKagarwal"
          target="_blank" rel="noopener noreferrer">@GaneshKagarwal</a>
      </footer>
    </section>
  );
}
