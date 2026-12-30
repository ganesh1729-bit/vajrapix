import { Bug, Lightbulb, Mail } from 'lucide-react';
import { site } from '../../config/site';

export function ContactView() {
  const cards = [
    { icon: Bug, title: 'Report a Bug', body: 'Include steps to reproduce and your browser version. Never email or attach private photos.',
      href: site.github + '/issues/new', link: 'Open GitHub issue' },
    { icon: Lightbulb, title: 'Request a Tool', body: 'Describe the image task you want to accomplish and what would help.',
      href: 'mailto:' + site.email + '?subject=Vajrapix%20tool%20request', link: site.email },
    { icon: Mail, title: 'Say Hi', body: 'Share feedback or get in touch with ' + site.creator + '.',
      href: 'https://x.com/' + site.social, link: '@' + site.social },
  ];
  return <main className="info-page">
    <h2 className="text-3xl font-bold">Contact</h2>
    <div className="grid gap-4 md:grid-cols-3">
      {cards.map(({ icon: Icon, title, body, href, link }) => <section key={title} className="flex flex-col gap-3">
        <Icon size={24} className="text-accent" /><h2>{title}</h2><p className="flex-1">{body}</p>
        <a className="break-all font-semibold underline underline-offset-4" href={href} target="_blank" rel="noreferrer">{link} ↗</a>
      </section>)}
    </div>
  </main>;
}
