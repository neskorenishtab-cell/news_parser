'use client';
import { useEffect, useState, useTransition } from 'react';
import type { Settings } from '@/lib/db';
import type { FeedHealth } from '@/lib/archive';
import FeedPanel from './FeedPanel';
import { criteria, defaults, labels } from '@/lib/editorial';
import { saveSettingsAction } from '../../actions';

import Templates from './Templates';
import './settings.css';

const tabs = [
  ['templates','Шаблони'], ['style','Стиль тексту'], ['morning','Ранкова добірка'],
  ['channels','Джерела'], ['ranking','Рейтинг'], ['ai-usage','Використання ШІ'],
];

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

export default function SettingsClient({ initial, health, admin, children }: { admin:boolean; children:React.ReactNode; initial: Settings; health: FeedHealth[] | null }) {
  const [s, setS] = useState(initial);
  const [topics, setTopics] = useState(initial.topics.join('\n'));
  const [channels, setChannels] = useState(initial.channels.map((c) => `t.me/${c}`).join('\n'));
  const [trusted, setTrusted] = useState(initial.trusted.join('\n'));
  const [blocked, setBlocked] = useState(initial.blocked.join('\n'));
  const [msg, setMsg] = useState('');
  const [busy, start] = useTransition();
  const [tab,setTab]=useState('templates');
  const current={s,topics,channels,trusted,blocked};
  const [saved,setSaved]=useState(current);
  const dirty=JSON.stringify(current)!==JSON.stringify(saved);

  useEffect(()=>{
    function syncTab(){
      const hash=location.hash.slice(1);
      const key=hash==='feeds'?'channels':hash;
      setTab(tabs.some(([id])=>id===key)?key:'templates');
    }
    syncTab();
    window.addEventListener('hashchange',syncTab);
    return ()=>window.removeEventListener('hashchange',syncTab);
  },[]);
  useEffect(()=>{
    if(tab==='channels' && location.hash==='#feeds') {
      const frame=requestAnimationFrame(()=>document.getElementById('feeds')?.scrollIntoView());
      return ()=>cancelAnimationFrame(frame);
    }
  },[tab]);
  useEffect(()=>{
    if(!dirty) return;
    function warn(e:BeforeUnloadEvent){ e.preventDefault(); e.returnValue=true; }
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);

  function reset(){
    setS(saved.s); setTopics(saved.topics); setChannels(saved.channels);
    setTrusted(saved.trusted); setBlocked(saved.blocked); setMsg('');
  }
  function save(){
    start(async()=>{
      setMsg('');
      try {
        const result=await saveSettingsAction({...s,topics:lines(topics),channels:lines(channels),trusted:lines(trusted),blocked:lines(blocked)});
        if(result.ok) setSaved(current);
        setMsg(result.ok?'Збережено для всієї команди':result.error);
      } catch {
        setMsg('Не вдалося зберегти зміни. Спробуйте ще раз.');
      }
    });
  }
  return (
    <>
      <h1 className="page-title">Стиль і шаблони</h1>
      <nav className="section-tabs" aria-label="Налаштування">
        {tabs.map(([id,name])=><button type="button" key={id} aria-current={tab===id?'page':undefined}
          onClick={()=>{history.replaceState(history.state,'','#'+id); setTab(id);}}>{name}</button>)}
      </nav>
      {tab==='templates' && <Templates value={s.autoTemplates} admin={admin && !busy}
        change={id=>{setMsg('');setS({...s,autoTemplates:{...s.autoTemplates,[id]:!s.autoTemplates[id]}})}} />}
      <fieldset className="settings-panel" disabled={!admin || busy} hidden={tab==='templates'||tab==='ai-usage'}
        onChange={()=>setMsg('')}>
        <section hidden={tab!=='style'}>
          <h2 className="sec">Правила тексту</h2>
          <span className="sub">Модель отримує ці правила для кожного поста.</span>
          <label className="field" aria-label="Правила тексту">
            <textarea rows={14} value={s.style} onChange={(e) => setS({ ...s, style: e.target.value })} />
          </label>
          <h2 className="sec">Приклади ваших постів</h2>
          <span className="sub">2–5 найкращих, розділіть рядком ---. Модель використовує їх як приклади.</span>
          <label className="field"><textarea rows={10} value={s.samples} onChange={(e) => setS({ ...s, samples: e.target.value })} placeholder={'Перший пост…\n---\nДругий пост…'} /></label>
          <label className="field">Підпис на картинках
            <input value={s.footer} onChange={(e) => setS({ ...s, footer: e.target.value })} />
          </label>
        </section>
        <section hidden={tab!=='morning'}>
          <h2 className="sec" id="morning">Теми для пошуку і ранкової добірки</h2>
          <label className="field">По одній на рядок<textarea rows={6} value={topics} onChange={(e) => setTopics(e.target.value)} /></label>
          <label className="field">Максимум чернеток у ранковій добірці
            <select value={s.morningLimit} onChange={e=>setS({...s,morningLimit:Number(e.target.value)})}>
              {[0,1,2,3,4].map(n=><option value={n} key={n}>{n || 'Вимкнути добірку'}</option>)}
            </select>
          </label>
          <label className="check"><input type="checkbox" disabled={!s.morningLimit} checked={s.morningReview}
            onChange={e=>setS({...s,morningReview:e.target.checked})}/>Одразу передавати ранкові чернетки на погодження</label>
          <span className="sub">Вимкнення добірки зупиняє її AI-запити. Збір джерел і заплановані публікації залишаються активними.</span>
        </section>
        <section hidden={tab!=='channels'}>
          <h2 className="sec" id="channels">Telegram-канали — джерела</h2>
          <span className="sub">Лише публічні канали. По одному на рядок: t.me/назва або @назва.</span>
          <label className="field"><textarea rows={8} value={channels} onChange={(e) => setChannels(e.target.value)} /></label>
          <h2 className="sec">Джерела</h2>
          <div className="row" style={{ alignItems: 'stretch' }}>
            <label className="field" style={{ flex: '1 1 200px' }}>Довіряємо<textarea rows={6} value={trusted} onChange={(e) => setTrusted(e.target.value)} /></label>
            <label className="field" style={{ flex: '1 1 200px' }}>Не беремо<textarea rows={6} value={blocked} onChange={(e) => setBlocked(e.target.value)} /></label>
          </div>
      <FeedPanel settings={s} onChange={setS} health={health} channels={[...new Set(lines(channels)
        .map(v=>v.replace(/^(?:https?:\/\/)?t\.me\/(?:s\/)?/i,'').replace(/^@/,'').split(/[/?#]/)[0].toLowerCase())
        .filter(v=>/^[a-z0-9_]{4,64}$/.test(v)))]} />
        </section>
      <section id="ranking" hidden={tab!=='ranking'}>
        <div className="head-row">
          <h2 className="sec">Редакційний рейтинг</h2>
          <button className="btn sm" type="button" onClick={()=>setS({...s,weights:defaults})}>Початкові ваги</button>
        </div>
        <span className="sub">Нуль вимикає критерій. Сума ваг автоматично перераховується до 100 балів. Важливість і користь оцінюються за ключовими словами, а кількість джерел — за різними доменами та каналами.</span>
        <div className="grid">
          {criteria.map(k=><label key={k} className="card">
            <span className="head-row">{labels[k]} <b>{s.weights[k]}</b></span>
            <input type="range" aria-label={labels[k]} min={0} max={100} value={s.weights[k]}
              onChange={e=>setS({...s, weights:{...s.weights,[k]:Number(e.target.value)}})}/>
          </label>)}
        </div>
      </section>
      </fieldset>
      <div hidden={tab!=='ai-usage'}>{children}</div>
      {(dirty || msg) && <div className="settings-actions" data-unsaved={dirty || undefined}>
        <span role="status" className={dirty && msg?'err':''}>{busy?'Зберігаємо…':msg || 'Є незбережені зміни'}</span>
        {dirty ? <div className="row">
          <button className="btn sm" disabled={busy} onClick={reset}>Скасувати</button>
          <button className="btn pri" disabled={busy} onClick={save}>Зберегти для всієї команди</button>
        </div> : <button className="btn sm" onClick={()=>setMsg('')}>Закрити</button>}
      </div>}
    </>
  );
}
