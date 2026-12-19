import Link from 'next/link';
import ActionButton from '@/components/ActionButton';
import { manualAction } from '../../actions';
import StatusBadge, { STATUS_LABEL } from '@/components/StatusBadge';
import { listDrafts, type Draft, type Status } from '@/lib/db';
import { kyivDateTimeLabel } from '@/lib/dates';

const TABS: { key: string; label: string; status: Status[] }[] = [
  { key: 'work', label: 'В роботі', status: ['draft', 'review', 'approved'] },
  { key: 'scheduled', label: 'Заплановані', status: ['scheduled'] },
  { key: 'attention', label: 'Помилки доставки', status: ['draft','review','approved','scheduled'] },
  { key: 'published', label: 'Опубліковані', status: ['published'] },
];

const KIND: Record<Draft['kind'], string> = { news: 'Новина', event: 'Своя подія', digest: 'Дайджест', greeting: 'Привітання' };

export default async function Drafts({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const key = (await searchParams).s ?? 'work';
  const tab = TABS.find((t) => t.key === key) ?? TABS[0];
  let items: Draft[] = [];
  try {
    items = await listDrafts({ status: tab.status, limit: 100,attention:tab.key==='attention' });
  } catch {
    return <div className="err" role="alert">Не вдалося завантажити чернетки.</div>;
  }
  return (
    <>
      <div className="head-row">
        <h1 className="page-title">Чернетки</h1>
        <ActionButton action={manualAction} label="+ Написати вручну" pending="Створюю…" className="btn pri" refresh={false}/>
        <div className="seg" role="tablist">
          {TABS.map((t) => (
            <Link key={t.key} href={`/drafts?s=${t.key}`} role="tab" aria-selected={t.key === tab.key} className={`btn sm${t.key === tab.key ? ' on' : ''}`} style={{ border: 0 }}>{t.label}</Link>
          ))}
        </div>
      </div>
      <div className="box">
        {items.length ? (
          items.map((d) => (
            <Link key={d.id} href={`/drafts/${d.id}`} className="list-row" style={{ color: 'inherit', textDecoration: 'none' }}>
              <img src={`/api/card/${d.id}?fmt=wide&v=${encodeURIComponent(d.updated_at)}`} alt="" width={160} height={90} style={{ objectFit: 'cover', background: 'var(--bg)' }} loading="lazy" />
              <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <b style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.3 }}>{d.headline || d.title || 'Без заголовка'}</b>
                <span className="muted">
                  {KIND[d.kind]} · {d.author ?? 'без автора'} ·{' '}
                  {d.status === 'published' && d.published_at ? `вийшов ${kyivDateTimeLabel(d.published_at)}` : d.status === 'scheduled' && d.scheduled_at ? `за планом ${kyivDateTimeLabel(d.scheduled_at)}` : `змінено ${kyivDateTimeLabel(d.updated_at)}`}
                </span>
                {d.delivery==='retry' && d.delivery_at && <span>Повтор після {kyivDateTimeLabel(d.delivery_at)} · Спроб {d.attempts} з 3</span>}
                {d.delivery==='sending' && <span>Очікуємо підтвердження Telegram</span>}
                {d.status==='scheduled' && d.delivery==='ready' && d.scheduled_at && Date.parse(d.scheduled_at)<=Date.now() &&
                  <span className="err">Час настав · очікує запуску черги</span>}
                {d.delivery==='failed' && <span>Автоповтор зупинено</span>}
                {d.note ? <span className="err" style={{ fontSize: 13 }}>{d.note}</span> : null}
              </div>
              <StatusBadge status={d.status} />
            </Link>
          ))
        ) : (
          <div className="list-row sub">Тут порожньо. {tab.key==='attention'?'Помилок доставки немає.':tab.key === 'work' ? <>Почніть з <Link href="/search">пошуку новин</Link> або <Link href="/event">своєї події</Link>.</> : `Немає постів зі статусом «${STATUS_LABEL[tab.status[0]]}».`}</div>
        )}
      </div>
    </>
  );
}
