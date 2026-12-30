import { LockKeyhole, Scan } from 'lucide-react';
import { useState } from 'react';
import { exhibits, framing, poster, type Exhibit } from '../../config/showcase';
import { PhotoButton } from '../../components/common/PhotoButton';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export function Preview({ id, active }: {id: Exhibit; active: boolean}) {
  return <>
    <img className={'absolute inset-0 size-full object-cover ' + framing(id)} loading="lazy"
      alt={exhibits[id][1]} src={poster(id)} />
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

function Card({ id, number }: {id: Exhibit; number: number}) {
  const navigate = useWorkspaceStore(s => s.navigate);
  const [, , title, badge, ...steps] = exhibits[id];
  const [active, toggle] = useState(false);
  return <article className={'flex min-w-0 flex-col overflow-hidden rounded-panel border border-border-subtle bg-surface-1 ' +
    (id === 'vault' ? 'md:col-span-2 md:flex-row' : '')}>
    <button aria-label={'Preview ' + badge} aria-pressed={active} onClick={() => toggle(!active)}
      onMouseEnter={() => toggle(true)} onMouseLeave={() => toggle(false)}
      className={'relative aspect-[2/1] overflow-hidden text-white ' + (id === 'vault' ? 'md:w-1/2' : '')}>
      <Preview id={id} active={active} />
      <span className="absolute top-3 left-3 rounded-control bg-black/80 px-3 py-2 font-mono text-xs">{active ? '− Original' : '+ ' + badge}</span>
    </button>
    <div className="flex flex-1 flex-col gap-4 p-5 lg:p-6">
      <h3 className="text-xl font-bold tracking-tight lg:text-2xl"><span className="mr-3 font-mono text-sm text-ink-muted">0{number}</span>{title}</h3>
      <ol className="grid flex-1 grid-cols-3 gap-3 text-sm text-ink-secondary">
        {steps.map((step,i) => <li key={step} className="border-t border-border-subtle pt-2"><b className="mr-1 font-mono text-ink-primary">{i+1}.</b>{step}</li>)}
      </ol>
      <div className="flex flex-wrap items-center gap-x-5">
        <button onClick={() => navigate(id)} className="rounded-control bg-ink-primary px-4 py-3 text-sm font-bold text-surface-1 hover:opacity-80">Open Tool</button>
        <PhotoButton id={id} />
      </div>
    </div>
  </article>;
}

export function Showcase() {
  return <div className="grid gap-5 md:grid-cols-2">
    {(Object.keys(exhibits) as Exhibit[]).map((id,i) => <Card key={id} id={id} number={i+1} />)}
  </div>;
}
