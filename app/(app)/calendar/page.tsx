import Link from 'next/link';
import ActionButton from '@/components/ActionButton';
import { customDates, draftsBetween, type Draft } from '@/lib/db';
import { BUILTIN_DATES, daysLeftLabel, kyivLocalToIso, kyivParts, MONTHS_GEN, upcomingDates, WEEKDAYS_SHORT } from '@/lib/dates';
import { addDateAction, deleteDateAction, greetingAction } from '../../actions';
import { member } from '@/lib/access';

export const maxDuration = 300;

const z = (n: number) => String(n).padStart(2, '0');

export default async function Calendar({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const canRemove=(await member()).role!=='author';
  const w = Number((await searchParams).w ?? 0) || 0;
  const now = new Date();
  const t = kyivParts(now);
  const todayUtc = Date.UTC(t.y, t.m - 1, t.d);
  const monday = todayUtc - (((t.wd + 6) % 7) * 86400000) + w * 7 * 86400000;
  const days = Array.from({ length: 7 }, (_, i) => new Date(monday + i * 86400000));
  const ymd = (d: Date) => `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}`;
  const from = kyivLocalToIso(`${ymd(days[0])}T00:00`);
  const to = kyivLocalToIso(`${ymd(new Date(monday + 7 * 86400000))}T00:00`);
  let posts: Draft[] = [];
  let custom: { id: number; md: string; name: string }[] = [];
  try {
    [posts, custom] = await Promise.all([draftsBetween(from, to), customDates()]);
  } catch {}
  const all = [...BUILTIN_DATES, ...custom];
  const byDay = days.map((d) => {
    const key = ymd(d);
    const md = key.slice(5);
    return {
      d,
      key,
      holidays: all.filter((x) => x.md === md).map((x) => x.name),
      posts: posts.filter((p) => {
        const k = kyivParts(new Date(p.published_at ?? p.scheduled_at!));
        return `${k.y}-${z(k.m)}-${z(k.d)}` === key;
      }),
    };
  });
  const label = `${days[0].getUTCDate()} ${MONTHS_GEN[days[0].getUTCMonth()]} – ${days[6].getUTCDate()} ${MONTHS_GEN[days[6].getUTCMonth()]}`;
  const ahead = upcomingDates(custom, now, 60);

  return (
    <>
      <div className="head-row">
        <h1 className="page-title">Контент-план</h1>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn sm" href={`/calendar?w=${w - 1}`} aria-label="Попередній тиждень">‹</Link>
          <b style={{ fontSize: 16, fontWeight: 600, padding: '0 8px' }}>{label}</b>
          <Link className="btn sm" href={`/calendar?w=${w + 1}`} aria-label="Наступний тиждень">›</Link>
          {w !== 0 ? <Link className="btn sm" href="/calendar">Цей тиждень</Link> : null}
        </div>
      </div>
      <div className="chips muted" style={{ fontSize: 13 }}>
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><i style={{ width: 12, height: 12, background: '#8a8a8a' }} />Новина</span>
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><i style={{ width: 12, height: 12, background: 'var(--accent)' }} />Своя подія</span>
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><i style={{ width: 12, height: 12, background: '#d8d8d8' }} />Привітання</span>
      </div>
      <div className="scroll-x">
        <div className="week">
          {byDay.map((x) => (
            <div key={x.key} className={`day${x.d.getTime() === todayUtc ? ' today' : ''}`}>
              <header><b style={{ fontSize: 15 }}>{WEEKDAYS_SHORT[x.d.getUTCDay()]}</b><b className="num">{x.d.getUTCDate()}</b></header>
              {x.holidays.map((h) => <div key={h} className="hol">{h}</div>)}
              <div className="items">
                {x.posts.map((p) => {
                  const k = kyivParts(new Date(p.published_at ?? p.scheduled_at!));
                  return (
                    <Link key={p.id} href={`/drafts/${p.id}`} className={`post-chip ${p.kind}`}>
                      <small>{z(k.hh)}:{z(k.mm)} · {p.status === 'published' ? 'опубліковано' : 'заплановано'}</small>
                      <span>{p.headline || p.title}</span>
                    </Link>
                  );
                })}
                {!x.posts.length && x.d.getTime() >= todayUtc ? <Link className="btn sm" href="/search" style={{ borderStyle: 'dashed', color: 'var(--ink-3)' }}>+ Знайти тему</Link> : null}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="cols">
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="sec">Пам'ятні та професійні дати попереду</h2>
          <div className="box">
            {ahead.map((a) => (
              <div className="list-row" key={a.md + a.name}>
                <b className="num" style={{ fontSize: 18, fontWeight: 600, color: 'var(--accent)', minWidth: 64 }}>{a.md.split('-').reverse().join('.')}</b>
                <div style={{ flex: '1 1 200px', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <b style={{ fontSize: 15, fontWeight: 600 }}>{a.name}</b>
                  <span className="muted">{daysLeftLabel(a.daysLeft)}</span>
                </div>
                <ActionButton className="btn sm" label="Підготувати привітання" pending="Пишу" refresh={false} action={greetingAction.bind(null, a.name, `${a.date.getUTCDate()} ${MONTHS_GEN[a.date.getUTCMonth()]}`)} />
              </div>
            ))}
          </div>
        </section>
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="sec">Свої дати</h2>
          <span className="sub">Дні народження партнерів, річниці організації, щорічні заходи. Повторюються щороку.</span>
          <form action={addDateAction} className="row" style={{ alignItems: 'flex-end' }}>
            <label className="field" style={{ flex: '0 1 180px' }}>Дата<input type="date" name="date" required /></label>
            <label className="field" style={{ flex: '1 1 220px' }}>Назва<input name="name" required placeholder="Річниця заснування осередку" /></label>
            <button className="btn" type="submit">Додати</button>
          </form>
          {custom.length ? (
            <div className="box">
              {custom.map((c) => (
                <div className="list-row" key={c.id}>
                  <span className="num" style={{ minWidth: 64 }}>{c.md.split('-').reverse().join('.')}</span>
                  <span style={{ flex: 1 }}>{c.name}</span>
                  {canRemove && <ActionButton className="btn link" label="Прибрати" action={deleteDateAction.bind(null, c.id)} />}
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </>
  );
}
