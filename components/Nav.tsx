'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'Сьогодні' },
  { href: '/feed', label: 'Стрічка новин' },
  { href: '/search', label: 'Пошук новин' },
  { href: '/event', label: 'Своя подія' },
  { href: '/calendar', label: 'Календар' },
  { href: '/drafts', label: 'Чернетки', count: true },
  { href: '/analytics', label: 'Аналітика' },
  { href: '/settings', label: 'Стиль і шаблони' },
  { href: '/system', label: 'Стан системи' },
  { href: '/team', label: 'Команда та журнал' },
];

export default function Nav({ drafts, name, admin }: { drafts: number; name: string; admin:boolean }) {
  const path = usePathname();
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  return (
    <nav className="nav" aria-label="Розділи">
      <div className="brand">
        <img src="/logo-light.png" alt="Захист Держави" width={160} height={63} />
        <small>Редакція новин</small>
      </div>
      <div className="links">
        {LINKS.filter(l=>admin || l.href!=='/team').map((l) => (
          <Link key={l.href} href={l.href} className={active(l.href) ? 'on' : ''}>
            {l.label}
            {l.count && drafts > 0 ? <span className="count">{drafts}</span> : null}
          </Link>
        ))}
      </div>
      <form className="who" action="/api/auth/logout" method="post">
        <span>{name}</span>
        <button type="submit">Вийти</button>
      </form>
    </nav>
  );
}
