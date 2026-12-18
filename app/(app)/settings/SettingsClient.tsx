'use client';
import { useState, useTransition } from 'react';
import type { Settings, Template } from '@/lib/db';
import { feeds } from '@/lib/feed-catalog';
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

export default function SettingsClient({ initial }: { initial: Settings }) {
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
        <h2 className="sec">Які шаблони Claude може обирати сам</h2>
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
          <span className="sub">Claude дотримується їх у кожному пості.</span>
          <label className="field" aria-label="Правила тексту">
            <textarea rows={14} value={s.style} onChange={(e) => setS({ ...s, style: e.target.value })} />
          </label>
          <h2 className="sec">Приклади ваших постів</h2>
          <span className="sub">2–5 найкращих, розділіть рядком ---. Claude переймає з них манеру.</span>
          <label className="field"><textarea rows={10} value={s.samples} onChange={(e) => setS({ ...s, samples: e.target.value })} placeholder={'Перший пост…\n---\nДругий пост…'} /></label>
          <label className="field">Підпис на картинках
            <input value={s.footer} onChange={(e) => setS({ ...s, footer: e.target.value })} />
          </label>
        </section>
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="sec">Теми для пошуку і ранкової добірки</h2>
          <label className="field">По одній на рядок<textarea rows={6} value={topics} onChange={(e) => setTopics(e.target.value)} /></label>
          <h2 className="sec" id="feeds">RSS для пошуку й ранкової добірки</h2>
          <span className="sub">Позначте видання й збережіть налаштування. Під час пошуку матеріали зі стрічок зберігатимуться в базі.</span>
          {feeds.map(f => <label className="check" key={f.url}>
            <input type="checkbox" checked={s.feeds.includes(f.url)} onChange={e => setS({ ...s,
              feeds: e.target.checked ? [...s.feeds, f.url] : s.feeds.filter(url => url !== f.url),
            })} /> {f.name}
          </label>)}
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
    </>
  );
}
