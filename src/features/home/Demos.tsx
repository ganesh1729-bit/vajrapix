import { useLanguage } from '../../i18n';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { framing, poster } from '../../config/showcase';
import { Preview } from './Showcase';

const clips = {
  inspector: 'Evidence graph', sanitizer: 'Plate redaction', forensics: 'ELA & loupe', vault: 'Lock a photo',
} as const;
type Clip = keyof typeof clips;

export function Player({ id, unavailable = false }: {id: Clip; unavailable?: boolean}) {
  const { t } = useLanguage();
  const video = useRef<HTMLVideoElement>(null);
  const [failed, fallback] = useState(unavailable);
  const [playing, play] = useState(false);
  const [active, show] = useState(true);
  useEffect(() => {
    if (!failed || !playing) return;
    const timer = window.setInterval(() => show(value => !value), 1350);
    return () => window.clearInterval(timer);
  }, [failed, playing]);
  function toggle() {
    if (failed) return play(!playing);
    const media = video.current!;
    if (!media.paused) media.pause();
    else {
      play(true);
      void media.play().catch((error: unknown) => {
        if (video.current !== media || (error instanceof DOMException && error.name === 'AbortError')) return;
        fallback(true);
        play(true);
      });
    }
  }
  return <div className="relative aspect-[8/5] overflow-hidden rounded-panel bg-black text-white">
    {failed ? <Preview id={id} active={active} /> :
      <video ref={video} playsInline muted loop preload="none" poster={poster(id)}
        aria-label={t(clips[id])} src={'/demos/' + id + '.webm'}
        className={'size-full ' + framing(id) + (playing ? ' object-contain' : ' object-cover')}
        onError={() => { fallback(true); play(true); }} onPause={() => play(false)} onPlay={() => play(true)} />}
    <button onClick={toggle} className="absolute bottom-3 start-3 flex items-center gap-2 rounded-full border border-white/50 bg-black/85 px-4 py-2 text-sm font-semibold">
      {playing ? <Pause size={16}/> : <Play size={16}/>}
      {failed ? t(playing ? 'Pause animated preview' : 'Play animated preview') : t(playing ? 'Pause demo' : 'Play demo')}
    </button>
  </div>;
}

export function Demos() {
  const { t } = useLanguage();
  const [id, select] = useState<Clip>('inspector');
  return <section className="grid items-center gap-6 lg:grid-cols-[1fr_2fr]">
    <div>
      <h2 className="mb-5 text-3xl font-bold tracking-tight">{t('Watch Tools in Action')}</h2>
      <div className="flex flex-wrap gap-2 lg:flex-col">
        {(Object.keys(clips) as Clip[]).map((key,i) =>
          <button key={key} aria-pressed={key === id} onClick={() => select(key)}
            className="flex items-center gap-3 rounded-control border border-border-subtle px-3 py-3 text-start text-sm font-semibold aria-pressed:border-accent aria-pressed:bg-accent-soft">
            <span className="font-mono text-xs">0{i+1}</span>{t(clips[key])}
          </button>)}
      </div>
    </div>
    <Player key={id} id={id} />
  </section>;
}
