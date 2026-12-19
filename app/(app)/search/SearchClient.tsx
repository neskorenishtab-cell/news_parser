'use client';
import { useMode } from '@/components/Mode';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { digestAction, postFromNewsAction, searchAction, skipAction, type SearchHit } from '../../actions';

import { periods } from '@/lib/search-period';
import { citationsAction, type CitationReport } from '../../actions';

function CitationPanel({hit}:{hit:SearchHit}) {
  const [report,setReport] = useState<CitationReport>();
  const [error,setError] = useState('');
  const [pending,start] = useTransition();
  const urls = hit.sources.filter(s=>s.type==='rss').map(s=>s.url).slice(0,5);
  if (!urls.length) return null;
  return <div style={{display:'grid',gap:10,overflowWrap:'anywhere'}}>
    <button type="button" className="btn sm" disabled={pending} onClick={()=>start(async()=>{
      setError('');
      setReport(undefined);
      const result = await citationsAction(urls);
      if (result.ok) setReport(result.data);
      else setError(result.error);
    })}>{pending ? 'Читаю статті…' : 'Знайти посилання на джерела · '+urls.length}</button>
    {error && <span className="err">{error}</span>}
    {report && <div aria-live="polite">
      <div className="sub">Прочитано статей RSS — {report.checked} з {urls.length}.</div>
      {!!report.unavailable.length && <p className="muted">Недоступні — {report.unavailable.join(', ')}</p>}
      {report.citations.length ? <p className="muted">Ці посилання знайдено в текстах. Відкрийте їх, щоб перевірити першоджерело.</p> :
        <p className="muted">Явних посилань на джерела не знайдено.</p>}
      {report.citations.map(c=><div key={c.url} style={{borderTop:'1px solid var(--line)',padding:'10px 0'}}>
        {c.explicit && <div className="why">Видання позначило як джерело</div>}
        <a href={c.url} target="_blank" rel="noopener noreferrer">{c.label} ↗</a>
        <div className="muted">{new URL(c.url).hostname} · згадують {c.from.join(', ')}</div>
        <p className="sub">{c.context}</p>
      </div>)}
    </div>}
  </div>;
}
const REGIONS = ['Вся Україна', 'Західна Україна', 'Львівщина', 'Львів', 'Світ про Україну'];
const TPL_HINT: Record<string, string> = { G: 'У новині сильне число — радимо шаблон «Цифра дня»', C: 'Є сильна пряма цитата — радимо шаблон «Цитата»' };

export default function SearchClient({ topics, channels, feeds }: { topics: string[]; channels: number; feeds: number }) {
  const [rss, setRss] = useState(feeds > 0);
  const [mode, setMode] = useState('');
  const [failed, setFailed] = useState<string[]>([]);
  const [report, setReport] = useState<{ total: number; selected: number; warnings: string[] }>();
  const [topic, setTopic] = useState('');
  const [period, setPeriod] = useState(72);
  const [region, setRegion] = useState(REGIONS[0]);
  const [lvivFirst, setLvivFirst] = useState(true);
  const canWeb=useMode()==='claude';
  const [web, setWeb] = useState(canWeb);
  const [official, setOfficial] = useState(canWeb);
  const [telegram, setTelegram] = useState(channels > 0);
  const rssOnly = rss && !web && !official && !telegram;
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [err, setErr] = useState('');
  const [busy, start] = useTransition();
  const [making, startMaking] = useTransition();
  const [makingId, setMakingId] = useState<number | 'digest' | null>(null);

  const run = (t = topic) => {
    setErr('');
    if (!t.trim()) return setErr('Напишіть тему або оберіть одну зі швидких');
    if (!web && !official && !telegram && !rss) return setErr('Оберіть хоча б одне джерело');
    setFailed([]);
    setReport(undefined);
    setHits(null);
    start(async () => {
      const r = await searchAction({ topic: t, hours: period, region, lvivFirst, web, official, telegram, rss });
      if (!r.ok) return setErr(r.error);
      setFailed(r.data.failed);
      setReport(r.data.channels);
      setMode(r.data.mode ?? '');
      setHits(r.data.hits);
      setOpen(r.data.hits.length ? 0 : null);
      setPicked(new Set());
    });
  };

  const make = (i: number) => {
    if (!hits) return;
    setMakingId(i);
    startMaking(async () => {
      const r = await postFromNewsAction(hits[i]);
      if (r && !r.ok) setErr(r.error);
      setMakingId(null);
    });
  };
  const digest = () => {
    if (!hits) return;
    setMakingId('digest');
    startMaking(async () => {
      const r = await digestAction([...picked].map((i) => hits[i]));
      if (r && !r.ok) setErr(r.error);
      setMakingId(null);
    });
  };
  const skip = (i: number) => {
    if (!hits) return;
    const h = hits[i];
    void skipAction(h.sources.map((s) => s.url));
    const next = hits.filter((_, k) => k !== i);
    setHits(next);
    setOpen(next.length ? 0 : null);
    setPicked(new Set());
  };
  const toggle = (i: number) => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const cur = hits && open != null ? hits[open] : null;
  const sourceCount = hits ? hits.reduce((a, h) => a + h.sources.length, 0) : 0;

  return (
    <>
      <h1 className="page-title">Що шукаємо сьогодні?</h1>
      <form className="box" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(); }}>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: '1 1 360px' }}>Тема
            <input id="topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Ветерани, повернення полонених, Львівщина" />
          </label>
          <label className="field" style={{ flex: '0 1 170px' }}>Період
            <select value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
              {periods.map(({ hours, label }) => <option key={hours} value={hours}>{label}</option>)}
            </select>
          </label>
          <button className="btn pri" type="submit" disabled={busy} style={{ minHeight: 48, padding: '0 28px' }}>
            {busy ? <span className="spinner" aria-hidden="true" /> : null}
            {busy ? 'Шукаю' : 'Знайти новини'}
          </button>
        </div>
        <div className="chips">
          <span className="muted" style={{ fontSize: 14, fontWeight: 600 }}>Де шукати:</span>
          {canWeb && <><label className="check boxed"><input type="checkbox" checked={web} onChange={(e) => setWeb(e.target.checked)} /> Сайти медіа</label>
          <label className="check boxed"><input type="checkbox" checked={official} onChange={(e) => setOfficial(e.target.checked)} /> Офіційні сайти</label></>}
          <label className="check boxed"><input type="checkbox" checked={telegram} disabled={!channels} onChange={(e) => setTelegram(e.target.checked)} /> Telegram-канали · {channels}</label>
          <label className="check boxed"><input type="checkbox" checked={rss} disabled={!feeds} onChange={e => setRss(e.target.checked)} /> RSS · {feeds}</label>
          {feeds > 0 && <button className="btn sm" type="button" onClick={() => {setRss(true); setTelegram(false); setWeb(false); setOfficial(false);}}>Лише RSS без Claude</button>}
          <Link href="/settings#feeds" style={{ fontSize: 14, fontWeight: 600 }}>Керувати джерелами</Link>
        </div>
        <div className="chips">
          {rssOnly || !canWeb ? <span className="sub">Пошук за темою і періодом. Назву регіону додайте до теми.</span> : <>
          <span className="muted" style={{ fontSize: 14, fontWeight: 600 }}>Регіон:</span>
          {REGIONS.map((r) => (
            <button key={r} type="button" className={`chip${region === r ? ' on' : ''}`} aria-pressed={region === r} onClick={() => setRegion(r)}>{r}</button>
          ))}
          </>}
          <label className="check" style={{ marginLeft: 'auto' }}><input type="checkbox" checked={lvivFirst} onChange={(e) => setLvivFirst(e.target.checked)} /> Новини Львівщини вище в списку</label>
        </div>
        <div className="chips">
          <span className="muted" style={{ fontSize: 14 }}>Швидкі теми:</span>
          {topics.map((t) => (
            <button key={t} type="button" className="chip" onClick={() => { setTopic(t); run(t); }}>{t}</button>
          ))}
        </div>
        {err ? <div className="err">{err}</div> : null}
        {report && <div role="status" className="sub">
          Telegram · знайдено текстових дописів за період — {report.total}, передано на аналіз — {report.selected}.
          {report.warnings.length > 0 && <details open>
            <summary>Історію прочитано частково або не вдалося завантажити</summary>
            <ul>{report.warnings.map(w => <li key={w}>{w}</li>)}</ul>
          </details>}
        </div>}
        {failed.length > 0 && <div role="status" className="sub">Не вдалося оновити RSS ({failed.join(', ')}). Для цих видань доступні лише раніше збережені матеріали.</div>}
      </form>

      {busy ? <div className="sub">Шукаю матеріали за темою…</div> : null}

      {hits && !busy ? (
        <>
          <div className="head-row">
            <h2 className="sec">{hits.length ? `${hits.length} подій з ${sourceCount} матеріалів · найкращі зверху` : 'Нічого не знайшлося — спробуйте ширшу тему або довший період'}</h2>
            <span className="muted">{mode || 'Однакові новини з різних джерел зібрано в одну картку'}</span>
          </div>
          <div className="cols" style={{ gap: 20 }}>
            <div style={{ flex: '1 1 520px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="grid">
                {hits.map((h, i) => (
                  <article key={i} className={`card${open === i ? ' open' : ''}`} style={{ opacity: h.seen ? 0.6 : 1 }}>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                      <span className={`score${h.score >= 80 ? ' hi' : ''}`}>{h.score}</span>
                      <h3 style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.3 }}>{h.title}</h3>
                    </div>
                    <div className="chips" style={{ gap: 8 }}>
                      {h.sources.slice(0, 2).map((s) => (
                        <a key={s.url} className={`src ${s.type ?? 'media'}`} href={s.url} target="_blank" rel="noopener noreferrer"><i aria-hidden="true" />{s.type === 'telegram' ? `TG · ${s.name}` : s.name}</a>
                      ))}
                      <span className="muted">{h.sources.length > 2 ? `+${h.sources.length - 2} · ` : ''}{h.sources.length} {h.sources.length === 1 ? 'джерело' : h.sources.length < 5 ? 'джерела' : 'джерел'}</span>
                    </div>
                    {h.why ? <span className="why">{h.why}</span> : null}
                    {h.review ? <span className="why">Можливе оновлення · перевірити</span> :
                      h.seen ? <span className="muted">Вже публікували</span> :
                      h.previousId ? <span className="muted">Є чернетка</span> : null}
                    <div className="row" style={{ marginTop: 'auto', gap: 8 }}>
                      <button type="button" className={`btn sm${open === i ? ' on' : ''}`} onClick={() => setOpen(i)}>{open === i ? 'Відкрито' : 'Переглянути'}</button>
                      <label className="check" style={{ fontSize: 13 }}><input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} /> У дайджест</label>
                      <button type="button" className="btn link" style={{ marginLeft: 'auto' }} onClick={() => skip(i)}>Не цікаво</button>
                    </div>
                  </article>
                ))}
              </div>
              {picked.size ? (
                <div className="box" style={{ padding: '16px 20px', display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                  <b style={{ fontSize: 16, fontWeight: 600 }} className="num">Вибрано {picked.size}</b>
                  <span className="sub">Один пост «Головне за тиждень» зі списком новин</span>
                  <button type="button" className="btn pri" style={{ marginLeft: 'auto' }} disabled={making} onClick={digest}>
                    {makingId === 'digest' ? <span className="spinner" aria-hidden="true" /> : null}Зробити дайджест
                  </button>
                  <button type="button" className="btn" onClick={() => setPicked(new Set())}>Скасувати</button>
                </div>
              ) : null}
            </div>
            {cur ? (
              <aside className="box" aria-label="Швидкий перегляд" style={{ flex: '0 1 380px', minWidth: 300, padding: 20, display: 'flex', flexDirection: 'column', gap: 16, position: 'sticky', top: 16 }}>
                <div className="head-row" style={{ alignItems: 'center' }}>
                  <span className="sub" style={{ fontWeight: 500 }}>Швидкий перегляд</span>
                  <button type="button" className="btn sm" aria-label="Закрити" onClick={() => setOpen(null)}>×</button>
                </div>
                <h2 style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.25 }}>{cur.title}</h2>
                {cur.review && <div className="why">{cur.review}. Звірте джерела перед публікацією.</div>}
                {cur.previousId && <Link href={'/drafts/'+cur.previousId}>
                  {cur.review ? 'Зіставити з попереднім матеріалом' : cur.seen ? 'Відкрити публікацію' : 'Відкрити чернетку'}
                </Link>}
                {cur.breakdown && <details>
                  <summary style={{cursor:'pointer'}}>Редакційний рейтинг · {cur.score} зі 100</summary>
                  {cur.breakdown.map(b => <div className="row" key={b.label} style={{justifyContent:'space-between',marginTop:6}}>
                    <span className="sub">{b.label}</span><b>+{b.points.toLocaleString('uk-UA')}</b>
                  </div>)}
                  <p className="muted">Бали заокруглено. Рейтинг визначає черговість перегляду. Факти потребують перевірки.</p>
                  <Link href="/settings#ranking">Налаштувати ваги</Link>
                </details>}
                <p className="sub" style={{ margin: 0, lineHeight: 1.5 }}>{cur.summary}</p>
                {cur.facts.length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span className="muted" style={{ fontWeight: 600 }}>Ключові факти</span>
                    <div className="facts">{cur.facts.map((f) => <div key={f}>{f}</div>)}</div>
                  </div>
                ) : null}
                {cur.numbers.length ? (
                  <div style={{ display: 'flex', gap: 8 }}>
                    {cur.numbers.slice(0, 2).map((n) => <div className="bignum" key={n.value + n.label}><b>{n.value}</b><span>{n.label}</span></div>)}
                  </div>
                ) : null}
                {cur.check ? <div style={{ background: 'var(--bg)', padding: 12, fontSize: 14, lineHeight: 1.5 }}><span className="muted" style={{ fontSize: 14 }}>Перевірити перед публікацією:</span> {cur.check}</div> : null}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="muted" style={{ fontWeight: 600 }}>Джерела · {cur.sources.length}</span>
                  {cur.sources.map((s,index) => (
                    <div key={s.url} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14, padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer">{s.type === 'telegram' ? `TG · ${s.name}` : s.name}</a>
                      <span className="muted">
                        {index === 0 && cur.sources.length > 1 && s.publishedAt && s.publishedAt !== cur.sources[1].publishedAt && 'Найраніше серед знайдених · '}
                        {s.publishedAt ? new Date(s.publishedAt).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : s.time}
                      </span>
                    </div>
                  ))}
                </div>
                <CitationPanel key={cur.sources.map(s=>s.url).join('|')} hit={cur} />
                {TPL_HINT[cur.template] ? (
                  <div style={{ background: 'var(--bg)', padding: 12, fontSize: 14, display: 'flex', gap: 12, alignItems: 'center' }}>
                    <span style={{ border: '1px solid #8a8a8a', fontWeight: 600, padding: '4px 8px', flex: 'none' }}>{cur.template}</span>
                    <span>{TPL_HINT[cur.template]}</span>
                  </div>
                ) : null}
                <button type="button" className="btn pri" style={{ minHeight: 48 }} disabled={making} onClick={() => make(open!)}>
                  {makingId === open ? <span className="spinner" aria-hidden="true" /> : null}
                  {makingId === open ? 'Пишу пост' : cur.review ? 'Створити чернетку оновлення' : cur.previousId || cur.seen ? 'Створити ще одну чернетку' : 'Зробити пост'}
                </button>
              </aside>
            ) : null}
          </div>
        </>
      ) : null}
    </>
  );
}
