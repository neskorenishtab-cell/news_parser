'use client';
import { Fragment, useState } from 'react';
import Icon from './Icon';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { group: 'Новини', icon: 'home' as const, href: '/', label: 'Сьогодні' },
  { group: '', icon: 'A' as const, href: '/feed', label: 'Стрічка новин' },
  { group: '', icon: 'search' as const, href: '/search', label: 'Пошук новин' },
  { group: 'Редакція', icon: 'plus' as const, href: '/event', label: 'Своя подія' },
  { group: '', icon: 'D' as const, href: '/calendar', label: 'Календар' },
  { group: '', icon: 'edit' as const, href: '/drafts', label: 'Чернетки', count: true },
  { group: '', icon: 'stats' as const, href: '/analytics', label: 'Аналітика' },
  { group: 'Налаштування', icon: 'settings' as const, href: '/settings', label: 'Стиль і шаблони' },
  { group: '', icon: 'system' as const, href: '/system', label: 'Стан системи' },
  { group: '', icon: 'team' as const, href: '/team', label: 'Команда та журнал' },
];

export default function Nav({ drafts, name, admin }: { drafts: number; name: string; admin:boolean }) {
  const [open,setOpen]=useState(false);
  const path = usePathname();
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  return (
    <nav className={open?'nav expanded':'nav'} aria-label="Розділи">
      <div className="brand">
        <img src="/logo-light.png" alt="Захист Держави" width={160} height={63} />
        <small>Редакція новин</small>
      </div>
      <button className="btn menu" aria-expanded={open} aria-controls="sections" onClick={()=>setOpen(!open)}>
        {open?'Закрити ×':'☰  Меню'}
      </button>
      <div className="links" id="sections">
        {LINKS.filter(l=>admin || l.href!=='/team').map((l) => (
          <Fragment key={l.href}>
          {l.group && <strong>{l.group}</strong>}
          <Link onNavigate={event=>{
            if(!active(l.href) && document.querySelector('[data-unsaved]') &&
              !window.confirm('Незбережені зміни буде втрачено. Перейти до іншого розділу?')){
              event.preventDefault();
              return;
            }
            setOpen(false);
          }} aria-current={active(l.href)?'page':undefined} href={l.href} className={active(l.href) ? 'on' : ''}>
            <Icon name={l.icon}/>{l.label}
            {l.count && drafts > 0 ? <span className="count">{drafts}</span> : null}
          </Link>
          </Fragment>
        ))}
      </div>
      <form className="who" action="/api/auth/logout" method="post">
        <span>{name}</span>
        <button type="submit">Вийти</button>
      </form>
    </nav>
  );
}
