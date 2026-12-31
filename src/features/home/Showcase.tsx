import { useLanguage } from '../../i18n';
import { LockKeyhole, Scan } from 'lucide-react';
import { useState } from 'react';
import { exhibits, framing, poster, type Exhibit } from '../../config/showcase';
import { PhotoButton } from '../../components/common/PhotoButton';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export function Preview({ id, active }: {id: Exhibit; active: boolean}) {
  const { t } = useLanguage();
  return <>
    <img className={'absolute inset-0 size-full object-cover ' + framing(id)} loading="lazy"
      alt={t(exhibits[id][1])} src={poster(id)} />
    <span aria-hidden className={'absolute inset-0 motion-safe:transition-opacity ' + (active ? 'opacity-100' : 'opacity-0')}>
      {id === 'sanitizer' && <span className="absolute top-[58%] left-[40%] h-[14%] w-[18%] rotate-5 border border-emerald-400 bg-black" />}
      {id === 'watermark' && <span className="absolute right-6 bottom-6 text-2xl font-bold text-black/65 italic">© Studio</span>}
      {id === 'inspector' && <span className="absolute right-4 bottom-4 border-l-2 border-accent bg-black/85 p-3 text-left font-mono text-xs text-emerald-300">DEMO / GPS<br/>40.75 N · 73.98 W</span>}
      {id === 'vault' && <span className="absolute inset-0 grid place-items-center bg-black/40 backdrop-blur-sm"><LockKeyhole size={46}/></span>}
      {id === 'ai' && <Scan className="absolute top-1/2 left-1/2 size-[70%] -translate-1/2 text-emerald-300" strokeWidth={0.6}/>}
      {id === 'convert' && <span className="absolute inset-[16%] grid place-items-center border border-white bg-black/50 font-mono">JPEG → WEBP</span>}
      {id === 'forensics' && <svg className="absolute inset-0 size-full" viewBox="0 0 1160 770" preserveAspectRatio="xMidYMid slice">
        <image href={poster(id)} width="1160" height="770" x="406" style={{clipPath:'inset(269px 738px 385px 330px)'}} />
        <path d="M330 269h92v116h-92zM736 269h92v116h-92zM422 327H736" fill="none" stroke="#34ffc2" strokeWidth="5"/>
      </svg>}
    </span>
  </>;
}

const notes = {
  inspector: 'Look here! GPS in the tags.',
  sanitizer: 'One black box. Goodbye, plate!',
  forensics: 'That neon sign looks familiar…',
  ai: 'Does the crop change the verdict?',
  watermark: 'A signature you can hide in plain sight.',
  convert: 'Same street, lighter file!',
  vault: 'A locked photo in a PNG disguise.',
} as const;

function Story({ id, number }: {id: Exhibit; number: number}) {
  const { t } = useLanguage();
  const navigate = useWorkspaceStore(s => s.navigate);
  const [, , title, badge, ...steps] = exhibits[id];
  const previewName = badge === 'WebP' ? badge : t(badge);
  const before = t('Before · Preview {{tool}}', { tool: previewName });
  const [active, toggle] = useState(false);
  return <article className="story" data-photo-side={number % 2 ? 'left' : 'right'}>
    <button aria-label={t('Preview {{tool}}', { tool: previewName })} aria-pressed={active} onClick={() => toggle(value => !value)}
      onPointerEnter={e => { if (e.pointerType === 'mouse') toggle(true); }}
      onPointerLeave={e => { if (e.pointerType === 'mouse') toggle(false); }}
      className="story-photo rounded-table text-white">
      <span className="relative block aspect-[3/2] overflow-hidden rounded-control">
        <Preview id={id} active={active} />
        <span className="absolute top-3 start-3 max-w-[90%] rounded-full bg-black/80 px-3 py-2 font-mono text-xs">
          {active ? t('After · Show original') : before} ↔
        </span>
      </span>
    </button>
    <div className="grid min-w-0 gap-5">
      <p className="marker marker-note flex items-center gap-2">
        <svg aria-hidden className="note-arrow shrink-0" viewBox="0 0 82 42" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
          <path d="M78 5Q49 42 5 24M19 14L4 24L16 38"/>
        </svg>
        <span className="relative">{t(notes[id])}
          <svg aria-hidden className="absolute -bottom-2 left-0 h-3 w-4/5" viewBox="0 0 200 12" preserveAspectRatio="none">
            <path fill="currentColor" d="M1 8Q84 -3 199 5L153 6Q84 4 3 11Z"/>
          </svg>
        </span>
      </p>
      <h3 className="flex items-center gap-3 text-[clamp(1.6rem,2.65vw,2.6rem)] leading-tight font-bold tracking-tight">
        <span className="marker relative grid h-12 w-14 shrink-0 place-items-center">0{number}
          <svg aria-hidden className="absolute inset-0" viewBox="0 0 56 48">
            <path d="M40 6C-2 -5 -11 49 28 44C64 39 61 -2 23 5" fill="none" stroke="currentColor" strokeWidth="3"/>
          </svg>
        </span>
        <span className="relative isolate">{title === 'Encrypted Vault (.vj)' ? t('Encrypted Vault') + ' (.vj)' : t(title)}
          <svg aria-hidden className="absolute bottom-0 -left-1 -z-10 h-2/5 w-full opacity-30" viewBox="0 0 200 20" preserveAspectRatio="none">
            <path fill="var(--paint)" d="M0 5L199 0L194 6L200 12L8 20L11 17L2 18Z"/>
          </svg>
        </span>
      </h3>
      <ol className="grid gap-2 text-sm text-ink-secondary lg:text-base">
        {steps.map((step,i) => <li key={step} className="flex gap-3"><b className="font-mono text-accent">0{i+1}</b>{t(step)}</li>)}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => navigate(id)} className="rounded-control bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover">{t('Open Tool')}</button>
        <PhotoButton id={id} />
      </div>
    </div>
  </article>;
}

export function Showcase() {
  return <div>
    {(Object.keys(exhibits) as Exhibit[]).map((id,i) => <Story key={id} id={id} number={i+1} />)}
  </div>;
}
