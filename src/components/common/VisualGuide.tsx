import { useLanguage } from '../../i18n';
import { useState } from 'react';
import { Modal } from '../layout/CommandPalette';
import { Diagram } from './GuideDiagram';

const lessons = {
  ELA: ['Error Level Analysis', 'Error gain', 'Re-save a JPEG and compare the pixels. A recent paste can glow brighter because its compression history differs.', 'Turn up the gain. Sharp text and high-contrast edges also glow.'],
  JPEG: ['JPEG Ghost & DQT', 'Re-save quality', 'Sweep JPEG quality and watch for a patch whose error dips separately from the frame. It may have been saved twice.', 'DQT tables describe the final encoder. A dip alone cannot establish an edit.'],
  Clone: ['Clone / Copy-Move Detector', 'Shift', 'Drag the copied texture. Each pair of blocks moves the same distance and direction.', 'Look for matching arrows across a whole patch. Repeating windows or brickwork can also match.'],
  Noise: ['Noise Residual & Luminance Gradient', 'Patch strength', 'The residual shows fine sensor grain. The gradient highlights changes in brightness.', 'A smooth island with an abrupt light boundary can suggest retouching. Denoising can smooth grain too.'],
  EXIF: ['EXIF Thumbnail Mismatch', 'Crop', 'A camera may store a small preview inside the file. Cropping the main photo can leave that older view intact.', 'Move the crop until the sun disappears. Check the preview for details you meant to hide.'],
  C2PA: ['C2PA signature verification', 'Original → changed bytes', 'Verify the signed manifest and signer chain, then compare the file hash with the recorded binding.', 'Change the example file and the hash check fails. Valid credentials establish provenance only. Missing credentials are common.'],
  FFT: ['FFT & Bit-Plane', 'Frequency / bit index', 'FFT maps repeating patterns to paired peaks. Faster repeats place peaks farther from the center.', 'Bit planes isolate one binary digit per channel. Bit 0 exposes tiny changes such as hidden marks or ordinary noise.'],
  Depth: ['AI Depth & Distance Estimator', 'Near → far', 'A local model estimates which objects sit closer. Move across the brightness scale to compare relative depth.', 'For distance, mark an object of known size. Perspective and assumed camera settings affect the estimate in meters.'],
  AI: ['AI Detection & Model Guide', 'Example score', 'Choose a detector and run the local ONNX scan. The browser can reuse cached model files until cleared or evicted.', 'Compare the frame and center crop. Scores reflect model confidence. Screenshots and heavy WhatsApp compression erase clues and can mislead even a confident model.'],
} as const;

type Topic = keyof typeof lessons;
export function VisualGuide({ ai = false }: {ai?: boolean}) {
  const { t, label: translate } = useLanguage();
  const [topic, select] = useState<Topic>(ai ? 'AI' : 'ELA');
  const [value, adjust] = useState(68);
  const [title, label, explanation, tip] = lessons[topic];
  return <section className="@container space-y-5">
    <h2 className="text-2xl font-bold tracking-tight">{t('How Forensics & AI Work')}</h2>
    <div className="flex flex-wrap gap-2">
      {(Object.keys(lessons) as Topic[]).map(key =>
        <button key={key} aria-pressed={topic === key} onClick={() => select(key)}
          className="rounded-full border border-border-subtle bg-surface-1 px-3 py-2 text-xs font-semibold aria-pressed:bg-accent aria-pressed:text-accent-ink">
          {translate(key)}
        </button>)}
    </div>
    <div className="grid items-center gap-5 @2xl:grid-cols-2">
      <div className="space-y-3">
        <Diagram topic={topic} value={value}/>
        <label className="block font-mono text-xs">{t(label)} · {topic === 'JPEG' ? 'Q'+Math.round(50+value/2) : value}
          <input className="mt-2 block w-full accent-accent" type="range" min="0" max="100" value={value}
            onChange={e => adjust(e.target.valueAsNumber)}/>
        </label>
      </div>
      <div className="space-y-3 text-sm leading-relaxed">
        <h3 className="text-xl font-bold">{t(title)}</h3>
        <p>{translate(explanation)}</p>
        <p className="text-ink-secondary">{translate(tip)}</p>
      </div>
    </div>
  </section>;
}

export function GuideDialog({ ai, close }: {ai: boolean; close: () => void}) {
  const { t } = useLanguage();
  return <Modal label={t('Visual Guide')} close={close}>
    <div className="max-h-[80dvh] overflow-auto p-5" onKeyDown={e => e.stopPropagation()}>
      <button className="float-right p-2 text-xs font-bold" onClick={close}>{t('Close ×')}</button>
      <VisualGuide ai={ai}/>
    </div>
  </Modal>;
}

export function GuideButton({ ai = false }: {ai?: boolean}) {
  const { t } = useLanguage();
  const [open, show] = useState(false);
  return <>
    <button aria-haspopup="dialog" className="rounded-control border border-border-subtle bg-surface-1 px-3 py-2 text-sm font-semibold hover:bg-surface-2"
      onClick={() => show(true)}>? {t('Visual Guide')}</button>
    {open && <GuideDialog ai={ai} close={() => show(false)}/>}
  </>;
}
