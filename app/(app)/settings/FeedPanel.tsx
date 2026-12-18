'use client';
import { useState } from 'react';
import { feeds } from '@/lib/feed-catalog';
import type { Settings } from '@/lib/db';
import type { FeedHealth } from '@/lib/archive';
import { channelKey, intervals } from '@/lib/source-policy';

const date = new Intl.DateTimeFormat('uk-UA', {
  timeZone: 'Europe/Kyiv', day: '2-digit', month: '2-digit', hour:'2-digit', minute:'2-digit',
});
const categories = [...new Set(feeds.map(f => f.category))];

export default function FeedPanel({ settings, onChange, health, channels }: {
  settings: Settings; onChange: (s: Settings) => void; health: FeedHealth[] | null; channels: string[];
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState('');
  const checks = new Map(health?.map(h => [h.url, h]));
  const active = new Set(settings.feeds);
  const visible = feeds.filter(f =>
    (!category || f.category === category) &&
    (!filter || (filter === 'active' ? active.has(f.url) : checks.get(f.url)?.count === null)) &&
    (f.name + ' ' + f.url).toLowerCase().includes(query.trim().toLowerCase()));
  function toggle(urls: string[], enabled: boolean) {
    const next = new Set(active);
    for (const url of urls) enabled ? next.add(url) : next.delete(url);
    onChange({...settings, feeds: [...next]});
  }
  function sourceCard(f: {name:string; url:string; category:string}, telegram = false) {
        const check = checks.get(f.url);
        const trust = settings.feedTrust[f.url] ?? 50;
        return <div className="card" key={f.url} style={{gap:8}}>
          {telegram ? <a href={f.url} target="_blank" rel="noreferrer"><b>{f.name}</b> ↗</a> : <><label className="check"><input type="checkbox" checked={active.has(f.url)} onChange={e=>toggle([f.url], e.target.checked)}/><b>{f.name}</b></label>
          <span className="muted">{f.category} · <a href={f.url} target="_blank" rel="noreferrer">RSS ↗</a></span></>}
          {health && <span className="muted">{!check ? 'Ще не перевірено' : <>
            {check.count === null ? <strong className="err">{telegram ? 'Неповна перевірка' : 'Помилка'}</strong> : 'Отримано записів — ' + check.count}
            {' · ' + date.format(new Date(check.checked))}
            {check.count === null && check.success && <><br/>Останнє успішне оновлення — {date.format(new Date(check.success))}</>}
          </>}</span>}
          <label className="field">Інтервал фонового збору
            <select aria-label={'Інтервал для ' + f.name} value={settings.intervals[f.url] ?? 0}
              onChange={e=>onChange({...settings, intervals:{...settings.intervals,[f.url]:Number(e.target.value)}})}>
              {intervals.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="row" style={{marginTop:'auto'}}>Довіра
            <input type="range" aria-label={'Довіра до ' + f.name} min={0} max={100} value={trust}
              onChange={e=>onChange({...settings,feedTrust:{...settings.feedTrust,[f.url]:Number(e.target.value)}})}/>
            <output>{trust}</output>
          </label>
        </div>;
  }
  return <section id="feeds" style={{display:'grid',gap:14}}>
    <h2 className="sec">Фоновий збір</h2>
    <span className="sub">Інтервал перевіряється під час запуску збирача. Зараз у проєкті заплановано один запуск на добу. Для частіших перевірок потрібен частіший запуск. Пошук і ранкова добірка оновлюють джерела одразу.</span>
    {channels.length > 0 && <>
      <h3 className="sec">Telegram · {channels.length}</h3>
      <div className="grid">{channels.map(c => sourceCard({ name:'@'+c, url:channelKey(c), category:'Telegram' },true))}</div>
    </>}
    <h2 className="sec">Джерела RSS · вибрано {active.size} з {feeds.length}</h2>
    <span className="sub">Довіру визначає редакція. За однакового збігу з темою вищий бал дає перевагу під час відбору 30 матеріалів. Початковий бал — 50 зі 100.</span>
    <div className="row">
      <input className="input" aria-label="Пошук джерел" placeholder="Видання або домен" value={query} onChange={e => setQuery(e.target.value)} />
      <select className="input" aria-label="Категорія" value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">Усі категорії</option>
        {categories.map(c => <option key={c}>{c}</option>)}
      </select>
      <select className="input" aria-label="Стан джерела" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">Усі джерела</option><option value="active">Вибрані</option><option value="failed">З помилками</option>
      </select>
    </div>
    <div className="row">
      <button type="button" className="btn sm" disabled={!visible.length} onClick={() => toggle(visible.map(f=>f.url), true)}>Вибрати показані ({visible.length})</button>
      <button type="button" className="btn link" disabled={!visible.length} onClick={() => toggle(visible.map(f=>f.url), false)}>Зняти вибір із показаних</button>
    </div>
    {!health && <div role="status" className="err">Не вдалося прочитати стан стрічок із бази.</div>}
    {!visible.length && <span className="sub">За цими фільтрами немає джерел.</span>}
    <div className="grid" style={{gridTemplateColumns:'repeat(auto-fill,minmax(min(100%,280px),1fr))',maxHeight:560,overflowY:'auto',padding:3}}>
      {visible.map(f => sourceCard(f))}
    </div>
  </section>;
}
