import Link from 'next/link';
import ActionButton from '@/components/ActionButton';
import AutomationPanel from './AutomationPanel';
import { member } from '@/lib/access';
import { counts, customDates, listDrafts } from '@/lib/db';
import { daysLeftLabel, kyivParts, MONTHS_GEN, MONTHS_SHORT, upcomingDates, WEEKDAYS } from '@/lib/dates';
import { greetingAction, statusAction, manualAction } from '../actions';

export const maxDuration = 300;

export default async function Home() {
  const canApprove=(await member()).role!=='author';
  const now = new Date();
  const p = kyivParts(now);
  const [c, morning, review, custom] = await Promise.all([
    counts(),
    listDrafts({ origin: 'morning', since: new Date(now.getTime() - 26 * 3600 * 1000).toISOString(), limit: 8 }),
    listDrafts({ status: ['review'], limit: 6 }),
    customDates(),
  ]).catch(() => [{ publishedWeek: 0, drafts: 0, review: 0, ready: 0 }, [], [], []] as const);
  const dates = upcomingDates(custom as { md: string; name: string }[], now).slice(0, 3);
  const kpis = [
    { label: 'Опубліковано за 7 днів', value: c.publishedWeek, accent: true },
    { label: 'Чернеток', value: c.drafts },
    { label: 'На погодженні', value: c.review },
    { label: 'Погоджено й заплановано', value: c.ready },
  ];
  return (
    <>
      <div className="head-row">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="eyebrow">{WEEKDAYS[p.wd][0].toUpperCase() + WEEKDAYS[p.wd].slice(1)}, {p.d} {MONTHS_GEN[p.m - 1]}</span>
          <h1 className="page-title">Сьогодні в редакції</h1>
        </div>
        <div className="row">
          <ActionButton action={manualAction} label="+ Написати вручну" pending="Створюю…" className="btn pri" refresh={false}/>
          <Link className="btn" href="/feed">До стрічки новин →</Link>
        </div>
      </div>
      <div className="kpis">
        {kpis.map((k) => (
          <div className="kpi" key={k.label}>
            <span>{k.label}</span>
            <b style={k.accent ? { color: 'var(--accent)' } : undefined}>{k.value}</b>
          </div>
        ))}
      </div>
      <div className="cols">
        <section style={{ flex: '2 1 480px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="head-row">
            <h2 className="sec">Ранкова добірка</h2>
            <Link href="/settings#morning" className="muted">Налаштувати добірку</Link>
          </div>
          <div className="box">
            {(morning as Awaited<ReturnType<typeof listDrafts>>).length ? (
              (morning as Awaited<ReturnType<typeof listDrafts>>).map((d) => (
                <div className="list-row" key={d.id}>
                  <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <b style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.3 }}>{d.title}</b>
                    <span className="muted">{d.sources[0]?.name ?? ''}</span>
                  </div>
                  <Link className="btn sm" href={`/drafts/${d.id}`}>Відкрити чернетку</Link>
                </div>
              ))
            ) : (
              <div className="list-row sub">За останні 26 годин ранкових чернеток немає.</div>
            )}
          </div>
          <Link href="/search" style={{ fontSize: 14, fontWeight: 600 }}>Шукати новини на іншу тему</Link>
          <h2 className="sec" style={{ marginTop: 12 }}>Чекає погодження</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(review as Awaited<ReturnType<typeof listDrafts>>).length ? (
              (review as Awaited<ReturnType<typeof listDrafts>>).map((d) => (
                <div className="card" key={d.id} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
                  <div style={{ flex: '1 1 240px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <b style={{ fontSize: 16, fontWeight: 600 }}>{d.headline || d.title}</b>
                    <span className="muted">{d.author ? `Підготував(ла) ${d.author}` : 'Автор не вказаний'}</span>
                  </div>
                  {canApprove && <ActionButton className="btn pri sm" label="Погодити" pending="Погоджую" action={statusAction.bind(null, d.id, d.revision, 'review', 'approved', undefined)} />}
                  <Link className="btn sm" href={`/drafts/${d.id}`}>Переглянути</Link>
                </div>
              ))
            ) : (
              <div className="sub">Нічого не чекає погодження.</div>
            )}
          </div>
        </section>
        <section style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <AutomationPanel />
          <h2 className="sec">Найближчі дати</h2>
          {dates.map((t) => (
            <div className="box" key={t.md + t.name} style={{ display: 'flex' }}>
              <div style={{ width: 76, flex: 'none', background: t.daysLeft <= 7 ? 'var(--accent)' : 'var(--step)', color: t.daysLeft <= 7 ? 'var(--accent-ink)' : 'var(--ink)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '12px 0' }}>
                <b style={{ fontSize: 28, lineHeight: 1 }} className="num">{t.date.getUTCDate()}</b>
                <span style={{ fontSize: 13, fontWeight: 600 }}>{MONTHS_SHORT[t.date.getUTCMonth()]}</span>
              </div>
              <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <b style={{ fontSize: 16, fontWeight: 600 }}>{t.name}</b>
                <span className="muted">{daysLeftLabel(t.daysLeft)}</span>
                <ActionButton className="btn link" label="Підготувати привітання" pending="Пишу привітання" refresh={false} action={greetingAction.bind(null, t.name, `${t.date.getUTCDate()} ${MONTHS_GEN[t.date.getUTCMonth()]}`)} />
              </div>
            </div>
          ))}
          <Link href="/calendar" style={{ fontSize: 14, fontWeight: 600 }}>Увесь календар</Link>
          <div className="card" style={{ marginTop: 8 }}>
            <b style={{ fontSize: 16, fontWeight: 600 }}>Є фото із заходу?</b>
            <span className="sub">Завантажте фото й кілька рядків нотаток. Пост і картинку зробимо за хвилину.</span>
            <Link className="btn pri" href="/event">Пост про свою подію</Link>
          </div>
        </section>
      </div>
    </>
  );
}
