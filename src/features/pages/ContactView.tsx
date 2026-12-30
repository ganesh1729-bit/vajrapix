import { AtSign, Bug, Lightbulb, Mail, MessageCircle } from 'lucide-react';
import { site } from '../../config/site';

export function ContactView() {
  const email = 'mailto:' + site.email;
  const social = 'https://x.com/' + site.social;
  const cards = [
    { icon: Bug, title: 'Report a Bug', body: 'Include steps to reproduce and your browser version. Never email or attach private photos.',
      href: site.github + '/issues/new', link: 'Open GitHub issue' },
    { icon: Lightbulb, title: 'Request a Tool', body: 'Describe the image task you want to accomplish and what would help.',
      href: email + '?subject=Vajrapix%20tool%20request', link: 'Email a request' },
    { icon: MessageCircle, title: 'Say Hi', body: 'Share feedback or get in touch with ' + site.creator + '.',
      href: social, link: 'Visit profile on X' },
  ];
  return <>
    <header className="space-y-4">
      <h2 className="text-3xl font-bold tracking-tight">Contact</h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-panel border border-border-subtle bg-surface-1 px-5 py-3 font-semibold">
        <a className="flex items-center gap-2 py-1 hover:underline" href={social} target="_blank" rel="noreferrer">
          <AtSign size={17} />@{site.social}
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
