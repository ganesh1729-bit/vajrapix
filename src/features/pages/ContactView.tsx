import { useLanguage } from '../../i18n';
import { site } from '../../config/site';

function brand(name: string, path: string) {
  return function BrandIcon({ size, className }: { size: number; className?: string }) {
    return <svg aria-hidden="true" data-brand={name} width={size} height={size} className={className}
      viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d={path} /></svg>;
  };
}
const X = brand('X', 'M18.9 2H22l-7.6 8.7L23.3 22h-7l-5.5-7.2L4.5 22H1.3l8-9.1L.8 2H8l5 6.7L18.9 2ZM6.9 3.8H4.4l12.8 16.4h2.4L6.9 3.8Z');
const Mail = brand('Gmail', 'M1 20V5a2 2 0 0 1 3.2-1.6L12 9.25l7.8-5.85A2 2 0 0 1 23 5v15h-4V9.5l-7 5.25L5 9.5V20Z');
const GitHub = brand('GitHub', 'M12 .7a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.55v-2.14c-3.21.7-3.88-1.36-3.88-1.36-.53-1.33-1.28-1.68-1.28-1.68-1.04-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.74.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.59.24 2.76.12 3.05.74.81 1.18 1.84 1.18 3.1 0 4.42-2.69 5.39-5.26 5.68.42.36.78 1.06.78 2.14v3.14c0 .31.21.67.8.55A11.5 11.5 0 0 0 12 .7Z');

export function ContactView() {
  const { t } = useLanguage();
  const email = 'mailto:' + site.email;
  const social = 'https://x.com/' + site.social;
  const cards = [
    { icon: GitHub, title: t('Report a Bug'), body: t('Include steps to reproduce and your browser version. Never email or attach private photos.'),
      href: site.github + '/issues/new', link: t('Open GitHub issue') },
    { icon: Mail, title: t('Request a Tool'), body: t('Describe the image task you want to accomplish and what would help.'),
      href: email + '?subject=Vajrapix%20tool%20request', link: t('Email a request') },
    { icon: X, title: t('Say Hi'), body: t('Share feedback or get in touch with {{name}}.', { name: site.creator }),
      href: social, link: t('Visit profile on X') },
  ];
  return <>
    <header className="space-y-4">
      <h2 className="text-3xl font-bold tracking-tight">{t('Contact')}</h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-panel border border-border-subtle bg-surface-1 px-5 py-3 font-semibold">
        <a className="flex items-center gap-2 py-1 hover:underline" href={social} target="_blank" rel="noreferrer">
          <X size={17} />@{site.social}
        </a>
        <a className="flex items-center gap-2 py-1 hover:underline" href={site.github} target="_blank" rel="noreferrer">
          <GitHub size={17} />GitHub
        </a>
        <a className="flex min-w-0 items-center gap-2 py-1 [overflow-wrap:anywhere] hover:underline" href={email}>
          <Mail size={17} className="shrink-0" />{site.email}
        </a>
      </div>
    </header>
    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
      {cards.map(({ icon: Icon, title, body, href, link }) => <section key={title} className="flex flex-col gap-3">
        <Icon size={24} className="text-accent" /><h2>{title}</h2><p className="max-w-prose flex-1">{body}</p>
        <a className="self-start font-semibold underline underline-offset-4" href={href} target="_blank" rel="noreferrer">{link} ↗</a>
      </section>)}
    </div>
  </>;
}
