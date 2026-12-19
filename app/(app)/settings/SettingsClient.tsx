'use client';
import { useState, useTransition } from 'react';
import type { Settings, Template } from '@/lib/db';
import type { FeedHealth } from '@/lib/archive';
import FeedPanel from './FeedPanel';
import { criteria, defaults, labels } from '@/lib/editorial';
import { saveSettingsAction } from '../../actions';

const TPL: { id: Template; name: string; when: string }[] = [
  { id: 'A', name: 'Новина', when: 'Звичайні новини без власного фото' },
  { id: 'B', name: 'Новина з фото', when: 'Коли до новини є ваше фото' },
  { id: 'C', name: 'Цитата', when: 'Пряма мова, звернення' },
  { id: 'D', name: 'Анонс', when: 'Подія з датою, часом і місцем' },
  { id: 'E', name: 'Привітання', when: 'Свята й професійні дні' },
  { id: 'F', name: 'Альбом', when: 'Своя подія з 3+ фото' },
  { id: 'G', name: 'Цифра дня', when: 'Коли в новині є сильне число' },
];

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

export default function SettingsClient({ initial, health }: { initial: Settings; health: FeedHealth[] | null }) {
  const [s, setS] = useState(initial);
  const [topics, setTopics] = useState(initial.topics.join('\n'));
  const [channels, setChannels] = useState(initial.channels.map((c) => `t.me/${c}`).join('\n'));
  const [trusted, setTrusted] = useState(initial.trusted.join('\n'));
  const [blocked, setBlocked] = useState(initial.blocked.join('\n'));
  const [msg, setMsg] = useState('');
  const [busy, start] = useTransition();
  const save = () =>
    start(async () => {
      setMsg('');
      const r = await saveSettingsAction({ ...s, topics: lines(topics), channels: lines(channels), trusted: lines(trusted), blocked: lines(blocked) });
      setMsg(r.ok ? 'Збережено для всієї команди' : r.error);
    });
  return (
    <>
      <div className="head-row">
        <h1 className="page-title">Стиль і шаблони</h1>
        <div className="row" style={{ gap: 12 }}>
          {msg ? <span className={msg.startsWith('Збережено') ? 'ok' : 'err'}>{msg}</span> : null}
          <button className="btn pri" type="button" disabled={busy} onClick={save}>{busy ? <span className="spinner" aria-hidden="true" /> : null}Зберегти для всієї команди</button>
        </div>
      </div>
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="sec">Шаблони для автоматичної генерації</h2>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          {TPL.map((t) => (
            <label key={t.id} className="card" style={{ gap: 4, cursor: 'pointer' }}>
              <b style={{ fontSize: 16, fontWeight: 600 }}>{t.id} · {t.name}</b>
              <span className="sub">{t.when}</span>
              <span className="check"><input type="checkbox" checked={s.autoTemplates[t.id]} onChange={(e) => setS({ ...s, autoTemplates: { ...s.autoTemplates, [t.id]: e.target.checked } })} /> Обирати автоматично</span>
            </label>
          ))}
        </div>
      </section>
      <div className="cols">
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
          <h2 className="sec" id="channels">Telegram-канали — джерела</h2>
          <span className="sub">Лише публічні канали. По одному на рядок: t.me/назва або @назва.</span>
          <label className="field"><textarea rows={8} value={channels} onChange={(e) => setChannels(e.target.value)} /></label>
          <h2 className="sec">Джерела</h2>
          <div className="row" style={{ alignItems: 'stretch' }}>
            <label className="field" style={{ flex: '1 1 200px' }}>Довіряємо<textarea rows={6} value={trusted} onChange={(e) => setTrusted(e.target.value)} /></label>
            <label className="field" style={{ flex: '1 1 200px' }}>Не беремо<textarea rows={6} value={blocked} onChange={(e) => setBlocked(e.target.value)} /></label>
          </div>
        </section>
      </div>
      <section id="ranking" style={{display:'grid',gap:12}}>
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
      <FeedPanel settings={s} onChange={setS} health={health} channels={[...new Set(lines(channels)
        .map(v=>v.replace(/^(?:https?:\/\/)?t\.me\/(?:s\/)?/i,'').replace(/^@/,'').split(/[/?#]/)[0].toLowerCase())
        .filter(v=>/^[a-z0-9_]{4,64}$/.test(v)))]} />
      <div className="row">
        <button className="btn pri" disabled={busy} type="button" onClick={save}>Зберегти для всієї команди</button>
        <span role="status">{msg}</span>
      </div>
    </>
  );
}
