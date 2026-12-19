'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { digestAction, postFromNewsAction } from '../../actions';
import { changeMarks, collectNow, loadChanges, loadFeed } from './actions';
import type { Cursor, FeedFilter, FeedItem, FeedSource, Mark } from '@/lib/news-feed';
import type { FoundEvent } from '@/lib/ai';
import { articleSnapshot } from '@/lib/events';
import { periods } from '@/lib/search-period';
import styles from './feed.module.css';
import { useMode } from '@/components/Mode';

const initial: FeedFilter = {tab:'all',query:'',category:'',source:'',hours:0};
const tabs = {all:'Стрічка', saved:'Збережені', hidden:'Приховані'} as const;
const clock = new Intl.DateTimeFormat('uk-UA', {timeZone:'Europe/Kyiv',dateStyle:'short',timeStyle:'short'});

function asEvent(item:FeedItem, source:FeedSource):FoundEvent {
  const {title, summary, url, published} = item;
  return {
    title, summary:summary.slice(0,4000), score:0, why:'', check:'', template:'A', region:'',
    date:published.slice(0,10), facts:[], numbers:[],
    sources:[{type:source.kind,name:source.name,url,publishedAt:published,
      ...(source.kind==='rss' ? {feed:source.key,...articleSnapshot({...item,feed:source.key})} : {})}],
  };
}

function MaterialChanges({item}:{item:FeedItem}) {
  const [versions,setVersions]=useState<Awaited<ReturnType<typeof loadChanges>>>();
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  async function open() {
    if (busy || versions) return;
    setFailed(false);
    setBusy(true);
    try { setVersions(await loadChanges(item.origin,item.url)); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <details onToggle={e=>{if(e.currentTarget.open) void open();}}>
    <summary>Джерело оновлено · попередні версії</summary>
    {busy && <span role="status">Завантаження…</span>}
    {failed && <button type="button" className="btn sm" onClick={open}>Спробувати ще раз</button>}
    {versions?.map(v=><div key={v.id} style={{borderTop:'1px solid var(--line)',paddingBlock:10}}>
      <div className="muted">Опубліковано {clock.format(new Date(v.published))} · Зміну виявлено {clock.format(new Date(v.replaced_at))}</div>
      {v.title && <b>{v.title}</b>}
      <div>{v.body}</div>
    </div>)}
  </details>;
}

export default function FeedClient() {
  const manual=useMode()==='manual';
  const [page,setPage] = useState<Awaited<ReturnType<typeof loadFeed>>>();
  const [filter,setFilter] = useState(initial);
  const [query,setQuery] = useState('');
  const [history,setHistory] = useState<Cursor[]>([]);
  const [selected,setSelected] = useState<string[]>([]);
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);
  const [writing,startWriting] = useTransition();
  const locked = useRef(false);
  const busy = loading || writing;
  const auto = !history.length && !selected.length && !writing && query===filter.query;
  const items = page?.items ?? [];
  const sources = page?.sources ?? [];
  const byKey = new Map(sources.map(s=>[s.key,s]));

  async function refresh(next=filter, stack=history, operation?:()=>Promise<string>) {
    if (locked.current) return;
    locked.current=true;
    setLoading(true);
    setError('');
    try {
      if (operation) setNotice(await operation());
      let data = await loadFeed(next,stack.at(-1) ?? null);
      if (!data.items.length && stack.length) {
        stack=[];
        data=await loadFeed(next,null);
      }
      setPage(data);
      setFilter(next);
      setHistory(stack);
      setSelected([]);
    } catch {
      setError('Не вдалося оновити стрічку. Перевірте з’єднання й повторіть спробу.');
    } finally {
      locked.current=false;
      setLoading(false);
    }
  }

  useEffect(()=>{ void refresh(); },[]);
  useEffect(()=>{
    if (!auto || loading) return;
    const timer = window.setInterval(()=>{
      if (document.visibilityState==='visible') void refresh();
    },60000);
    return ()=>window.clearInterval(timer);
  },[auto,loading,filter]);

  function apply(patch:Partial<FeedFilter>) {
    setNotice('');
    void refresh({...filter,query,...patch},[]);
  }
  function mark(action:Mark,urls=selected) {
    void refresh(filter,history,async()=> 'Оброблено матеріалів — '+await changeMarks(urls,action));
  }
  function collect() {
    void refresh(filter,[],async()=>{
      const result = await collectNow();
      return 'Додано або оновлено — '+result.changed+
        (result.warnings.length ? '. Перевірте джерела — '+result.warnings.join(', ') : '');
    });
  }
  function write(rows:FeedItem[]) {
    setError('');
    startWriting(async()=>{
      const events = rows.map(i=>asEvent(i,byKey.get(i.origin)!));
      const result = events.length===1 ? await postFromNewsAction(events[0]) : await digestAction(events);
      if (!result.ok) setError(result.error);
    });
  }

  return <>
    <div className="head-row">
      <h1 className="page-title">Стрічка новин</h1>
      <div className="row">
        <button className="btn" disabled={busy} onClick={()=>void refresh()}>Оновити список</button>
        <button className="btn pri" disabled={busy || !sources.length} onClick={collect}>Зібрати з джерел</button>
      </div>
    </div>
    <div className="muted" role="status">
      {writing ? 'Готуємо чернетку…' : loading ? 'Оновлення…' : page &&
        <>Архів станом на {clock.format(new Date(page.updated))} за Києвом · {auto ? 'Перевірка щохвилини' : 'Автооновлення на паузі'}</>}
      {notice && <div>{notice}</div>}
    </div>
    {error && <div role="alert">{error}</div>}
    <fieldset className={styles.controls} disabled={busy}>
      <div className="section-tabs">
        {(Object.keys(tabs) as FeedFilter['tab'][]).map(tab=>
          <button key={tab} aria-current={filter.tab===tab?'true':undefined}
            onClick={()=>apply({tab})}>{tabs[tab]}</button>)}
      </div>
      <form className={styles.filters} onSubmit={e=>{e.preventDefault();apply({});}}>
        <label className="field">Слово або фраза
          <input placeholder="Пошук у стрічці" type="search" maxLength={160} value={query} onChange={e=>setQuery(e.target.value)} />
        </label>
        <label className="field">Період
          <select value={filter.hours} onChange={e=>apply({hours:Number(e.target.value)})}>
            <option value={0}>Весь архів</option>
            {periods.map(p=><option key={p.hours} value={p.hours}>{p.label}</option>)}
            <option value={720}>30 днів</option>
          </select>
        </label>
        <label className="field">Категорія
          <select value={filter.category} onChange={e=>apply({category:e.target.value,source:''})}>
            <option value="">Усі категорії</option>
            {[...new Set(sources.map(s=>s.category))].map(c=><option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="field">Джерело
          <select value={filter.source} onChange={e=>apply({source:e.target.value})}>
            <option value="">Усі джерела</option>
            {sources.filter(s=>!filter.category || filter.category===s.category).map(s=>
              <option key={s.key} value={s.key}>{s.name}</option>)}
          </select>
        </label>
        <div className="row">
          <button className="btn pri">Знайти</button>
          <button className="btn" type="button" onClick={()=>{setQuery('');apply({...initial,tab:filter.tab});}}>Скинути</button>
        </div>
      </form>
      <div className="muted">Закладки й приховування спільні для редакції. {manual?'У чернетку потрапляє вихідний текст. Відредагуйте його перед публікацією.':'Створення поста або дайджесту викликає модель.'}</div>
      {!!items.length && <div className="row">
        <label className="check"><input type="checkbox" checked={selected.length===items.length}
          onChange={e=>setSelected(e.target.checked?items.map(i=>i.url):[])} />Уся сторінка ({selected.length}/{items.length})</label>
        {!!selected.length && <>
          <button className="btn sm" onClick={()=>mark(filter.tab==='saved'?'unsave':'save')}>{filter.tab==='saved'?'Зняти закладки':'Зберегти'}</button>
          <button className="btn sm" onClick={()=>mark(filter.tab==='hidden'?'show':'hide')}>{filter.tab==='hidden'?'Повернути':'Приховати'}</button>
          <button className="btn sm" disabled={selected.length<2 || selected.length>10}
            onClick={()=>write(items.filter(i=>selected.includes(i.url)))}>Дайджест із 2–10 новин</button>
        </>}
      </div>}
      {page && !items.length && <p>{sources.length ? 'Матеріалів немає. Змініть фільтри або зберіть новини з джерел.' :
        <Link href="/settings">Увімкніть RSS або Telegram у налаштуваннях →</Link>}</p>}
      {items.map(i=><article className={'box '+styles.article} key={i.url}>
        <div className="row">
          <label className="check"><input type="checkbox" aria-label={'Вибрати '+i.title} checked={selected.includes(i.url)}
            onChange={e=>setSelected(e.target.checked?[...selected,i.url]:selected.filter(url=>url!==i.url))}/>
            {byKey.get(i.origin)?.name}</label>
          <span className="muted">{byKey.get(i.origin)?.category} · {clock.format(new Date(i.published))}{i.hidden && ' · Приховано'}</span>
        </div>
        <h2><a href={i.url} target="_blank" rel="noopener noreferrer">{i.title || 'Відкрити джерело'} ↗</a></h2>
        {i.summary && (i.summary.length>320 ? <details><summary>{i.summary.slice(0,320)}…</summary>{i.summary.slice(320)}</details> : i.summary)}
        {i.last_version && <MaterialChanges key={i.last_version} item={i}/>}
        <div className="row">
          <button className={i.saved?'chip on':'chip'} aria-pressed={i.saved} onClick={()=>mark(i.saved?'unsave':'save',[i.url])}>
            {i.saved?'★ Зняти закладку':'☆ Зберегти'}</button>
          <button className="btn sm" onClick={()=>mark(i.hidden?'show':'hide',[i.url])}>{i.hidden?'Повернути':'Приховати'}</button>
          <button className="btn sm" onClick={()=>write([i])}>{manual?'У чернетку':'Створити пост'}</button>
        </div>
      </article>)}
      {(!!history.length || page?.next) && <div className="row">
        <button className="btn" disabled={!history.length} onClick={()=>void refresh(filter,history.slice(0,-1))}>← Назад</button>
        Сторінка {history.length+1}
        <button className="btn" disabled={!page?.next} onClick={()=>page?.next && void refresh(filter,[...history,page.next])}>Далі →</button>
      </div>}
    </fieldset>
  </>;
}
