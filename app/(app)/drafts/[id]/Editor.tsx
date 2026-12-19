'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import PhotoPicker from '@/components/PhotoPicker';
import { accents, cardOptions, scales, spacing } from '@/lib/card-options';
import CardExport from './CardExport';
import StatusBadge from '@/components/StatusBadge';
import { useMode } from '@/components/Mode';
import type { relatedDrafts } from '@/lib/materials';
import FactPanel from './FactPanel';
import { postFormats } from '@/lib/post-tools';
import type { Content, Revision } from '@/lib/versions';
import { versionsAction, headlinesAction } from '../../../actions';
import type { CardFields, Draft, Format, Status, Template } from '@/lib/db';
import { isoToKyivLocal, kyivDateTimeLabel } from '@/lib/dates';
import { deleteDraftAction, publishAction, rewriteAction, saveDraftAction, scheduleAction, statusAction, type DraftPatch } from '../../../actions';

const TEMPLATES: { id: Template; name: string }[] = [
  { id: 'A', name: 'Новина' },
  { id: 'B', name: 'З фото' },
  { id: 'C', name: 'Цитата' },
  { id: 'D', name: 'Анонс' },
  { id: 'E', name: 'Свято' },
  { id: 'F', name: 'Альбом' },
  { id: 'G', name: 'Цифра' },
];
const FORMATS: { id: Format; name: string }[] = [
  { id: 'wide', name: '16:9' },
  { id: 'square', name: '1:1' },
  { id: 'portrait', name: '4:5' },
  { id: 'story', name: '9:16' },
];
const FIELDS: Record<Template, { key: keyof CardFields; label: string; ph?: string }[]> = {
  A: [{ key: 'subtitle', label: 'Підзаголовок (видно у вертикальних форматах)' }],
  B: [],
  C: [{ key: 'quote', label: 'Цитата' }, { key: 'author', label: 'Хто сказав' }, { key: 'label', label: 'Підпис внизу', ph: 'Дискусійний клуб, Львів' }],
  D: [{ key: 'date', label: 'Дата', ph: '22 грудня' }, { key: 'weekday', label: 'День тижня', ph: 'вівторок' }, { key: 'time', label: 'Час', ph: '17:00' }, { key: 'place', label: 'Місце', ph: 'Площа Ринок, Львів' }, { key: 'partner', label: 'Партнер' }, { key: 'label', label: 'Рядок над заголовком', ph: 'Рух молодих «Захист Держави»' }],
  E: [{ key: 'date', label: 'Дата', ph: '22 грудня' }, { key: 'subtitle', label: 'Рядок під заголовком' }],
  F: [{ key: 'label', label: 'Рядок над заголовком', ph: 'ДИСКУСІЙНИЙ КЛУБ · 17 ГРУДНЯ' }],
  G: [{ key: 'number', label: 'Число', ph: '502' }, { key: 'subtitle', label: 'Пояснення під заголовком' }],
};
const QUICK = ['Скороти на 30%', 'Офіційніше', 'Тепліше', 'Більше про Львів', 'Прибери канцеляризми', 'Виправ правопис', 'Спрости речення', 'Додай заклик долучитися до команди'];
const STEPS: { s: Status; label: string }[] = [
  { s: 'draft', label: 'Чернетка' },
  { s: 'review', label: 'На погодженні' },
  { s: 'approved', label: 'Погоджено' },
  { s: 'published', label: 'Опубліковано' },
];

function tgNodes(text: string) {
  const out: React.ReactNode[] = [];
  const re = /\*\*([\s\S]+?)\*\*|__([\s\S]+?)__/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] != null ? <b key={m.index}>{m[1]}</b> : <i key={m.index}>{m[2]}</i>);
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

export default function Editor({ draft, telegramReady, related,role }: {
  role:import('@/lib/auth').Role;
  draft: Draft; telegramReady: boolean; related:Awaited<ReturnType<typeof relatedDrafts>>;
}) {
  const router = useRouter();
  const [d, setD] = useState(draft);
  const canPublish=role!=='author';
  const canGenerate=useMode()!=='manual';
  const readOnly=d.status==='published' || (!canPublish && d.status!=='draft');
  const [version, setVersion] = useState(draft.updated_at);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [instr, setInstr] = useState('');
  const [when, setWhen] = useState(draft.scheduled_at ? isoToKyivLocal(draft.scheduled_at) : '');
  const [busy, start] = useTransition();
  const [busyKey, setBusyKey] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<DraftPatch>({});
  const revision = useRef(draft.revision);
  const edits = useRef(0);
  const queue = useRef(Promise.resolve(true));
  const writing = useRef(false);
  const [proposal,setProposal] = useState<Content>();
  const [titles,setTitles] = useState<string[]>([]);
  const [history,setHistory] = useState<Revision[]>();
  const [postFormat,setPostFormat] = useState(0);
  const [feedback,setFeedback] = useState('');

  const savePending = async () => {
    const changes = pending.current;
    pending.current = {};
    if (!Object.keys(changes).length) return true;
    writing.current = true;
    setSaving('saving');
    try {
      const r = await saveDraftAction(d.id, changes, revision.current);
      if (!r.ok) throw new Error(r.error);
      revision.current = r.data.revision;
      setVersion(r.data.updated_at);
      setSaving(Object.keys(pending.current).length ? 'saving' : 'saved');
      return true;
    } catch (error) {
      pending.current = {...changes,...pending.current};
      setSaving('error');
      setErr(error instanceof Error ? error.message : 'Не вдалося зберегти зміни');
      return false;
    } finally {
      writing.current = false;
    }
  };
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    queue.current = queue.current.then(savePending);
    return queue.current;
  };
  const patch = (p: DraftPatch, now = false) => {
    if (readOnly) return;
    edits.current++;
    setProposal(undefined);
    setTitles([]);
    setHistory(undefined);
    setSaving('saving');
    setD((x) => ({ ...x, ...p, fields: p.fields ?? x.fields }));
    pending.current = { ...pending.current, ...p };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, now ? 0 : 900);
  };
  const setField = (k: keyof CardFields, v: string) => patch({ fields: { ...d.fields, [k]: v } });

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (writing.current || Object.keys(pending.current).length) e.preventDefault();
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, []);

  const act = (key: string, fn: () => Promise<{ ok: boolean; error?: string } | void>, done?: string) => {
    setErr('');
    setMsg('');
    setBusyKey(key);
    start(async () => {
      try {
        if (!(await flush())) return;
        const r = await fn();
        if (r && !r.ok) return setErr(r.error ?? 'Помилка');
        if (done) {
          setMsg(done);
          router.refresh();
        }
      } catch {
        setErr('Не вдалося виконати дію. Перевірте з’єднання.');
      } finally {
        setBusyKey('');
      }
    });
  };

  const setStatus = (s: Status, done: string) =>
    act(s, async () => {
      const note=s==='draft' ? feedback.trim() : '';
      const r = await statusAction(d.id,revision.current,d.status,s,note);
      if (r.ok) {
        setD(x=>({...x,status:s,scheduled_at:null,note:note || null,delivery:'ready',delivery_at:null}));
        setFeedback('');
      }
      return r;
    }, done);

  const doRewrite = (text: string) => {
    if (!text.trim()) return setErr('Напишіть, що змінити');
    const generation = edits.current;
    setProposal(undefined);
    act('rewrite', async () => {
      const r = await rewriteAction(d.id, text,revision.current);
      if (r.ok && generation===edits.current) setProposal(r.data);
      return r;
    });
  };

  const loadHistory = (older=false) => {
    const generation = edits.current;
    act('history',async()=>{
      const before = older && history?.length ? history[history.length-1].revision : revision.current;
      const r = await versionsAction(d.id,before);
      if (r.ok && generation===edits.current) setHistory(older ? [...(history??[]),...r.data] : r.data);
      return r;
    });
  };
  const suggest = () => {
    const generation = edits.current;
    act('titles',async()=>{
      const r = await headlinesAction(d.id,revision.current);
      if (r.ok && generation===edits.current) setTitles(r.data);
      return r;
    });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(d.text);
      setMsg('Текст скопійовано');
    } catch {
      setErr('Не вдалося скопіювати — виділіть текст вручну');
    }
  };

  const channel = process.env.NEXT_PUBLIC_TELEGRAM_CHANNEL ?? 'zakhyst_lviv';
  const checkText = [d.text,d.headline || d.title,...FIELDS[d.template].map(({key})=>{
    const value = d.fields[key];
    return key === 'quote' && value ? '«'+value+'»' : value;
  })].filter(Boolean).join('\n');
  const stepIdx = d.status === 'scheduled' ? 2 : STEPS.findIndex((s) => s.s === d.status);
  const img = `/api/card/${d.id}?fmt=${d.format}&v=${encodeURIComponent(version)}`;
  const style = cardOptions(d.fields);
  const B = (key: string) => (busy && busyKey === key ? <span className="spinner" aria-hidden="true" /> : null);

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Link href="/drafts" onNavigate={e=>{
          if (writing.current || Object.keys(pending.current).length) {
            e.preventDefault();
            void flush().then(ok=>{if (ok && !Object.keys(pending.current).length) router.push('/drafts');});
          }
        }} style={{ fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>← До чернеток</Link>
        <div className="head-row">
          <h1 className="page-title">{d.status === 'published' ? 'Опублікований пост' : 'Чернетка посту'}</h1>
          <span className="muted">
            {d.author ? `Автор: ${d.author} · ` : ''}
            {saving === 'saving' ? 'Зберігаю…' : saving === 'saved' ? 'Збережено' : saving === 'error' ? 'Не збережено' : ''}
          </span>
        </div>
        <div role="list" aria-label="Статус посту" style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {STEPS.map((s, i) => (
            <div role="listitem" key={s.s} style={{ flex: '1 1 140px', padding: '8px 12px', fontSize: 14, fontWeight: 600, background: i === stepIdx ? 'var(--step)' : 'var(--panel)', color: i <= stepIdx ? 'var(--ink)' : 'var(--ink-3)', boxShadow: i === stepIdx ? 'inset 0 -2px 0 var(--accent)' : 'none' }}>
              {i + 1}. {s.label}
            </div>
          ))}
        </div>
        {d.sources.length ? (
          <span className="muted" style={{ fontSize: 14 }}>
            За матеріалами:{' '}
            {d.sources.slice(0, 4).map((s, i) => (
              <span key={s.url}>{i ? ', ' : ''}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></span>
            ))}
          </span>
        ) : null}
        {related.length>0 && <details>
          <summary style={{cursor:'pointer'}}>Пов’язані матеріали ({related.length})</summary>
          {related.map(row=><div key={row.id} className="list-row">
            <div style={{display:'grid',gap:4,flex:'1 1 260px'}}>
              <Link href={'/drafts/'+row.id} target="_blank" rel="noopener">{row.title || 'Без заголовка'} ↗</Link>
              <span className="muted">{kyivDateTimeLabel(row.created_at)} · {row.reason}</span>
            </div>
            <StatusBadge status={row.status}/>
          </div>)}
        </details>}
        {d.note ? <div className="err">{d.status==='draft' && d.delivery==='ready' && <b>На доопрацювання · </b>}{d.note}</div> : null}
        {d.delivery==='retry' && d.delivery_at && <span>Повтор не раніше {kyivDateTimeLabel(d.delivery_at)} · Спроб {d.attempts} з 3</span>}
        {saving==='error' && <div className="err" role="alert">{err}
          <button className="btn sm" type="button" onClick={()=>{setErr('');void flush();}}>Повторити збереження</button>
        </div>}
        {d.status==='scheduled' && <span className="sub">Зміни та відновлення версії збережуть поточний час публікації.</span>}
      </div>

      <div className="cols" style={{ gap: 28 }}>
        <section aria-label="Картинка" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <img src={img} alt="Картинка посту" style={{ display: 'block', width: '100%', maxHeight: 640, objectFit: 'contain', background: 'var(--bg)', border: '1px solid var(--line)' }} />
          <div inert={readOnly} style={{display:'contents'}}>
          <div className="field">Шаблон
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8 }}>
              {TEMPLATES.map((t) => (
                <button key={t.id} type="button" className={`btn sm${d.template === t.id ? ' on' : ''}`} onClick={() => patch({ template: t.id }, true)}>{t.id} · {t.name}</button>
              ))}
            </div>
          </div>
          <div className="row">
            <div className="seg" role="group" aria-label="Формат">
              {FORMATS.map((f) => (
                <button key={f.id} type="button" className={d.format === f.id ? 'on' : ''} onClick={() => patch({ format: f.id }, true)}>{f.name}</button>
              ))}
            </div>
          </div>
          <details>
            <summary style={{cursor:'pointer'}}>Оформлення шаблону</summary>
            <div style={{display:'grid',gap:12,paddingTop:12}}>
              <div className="row" role="group" aria-label="Колір акценту">
                {accents.map(([color,name])=><button type="button" key={color} className={style.accent===color?'chip on':'chip'}
                  aria-pressed={style.accent===color} onClick={()=>setField('accent',color)}>
                  <span style={{color}} aria-hidden="true">● </span>{name}
                </button>)}
              </div>
              <div className="row">
                <label className="field">{d.template==='C'?'Розмір цитати':'Розмір заголовка'}
                  <select value={style.scale} onChange={e=>setField('scale',e.target.value)}>
                    {scales.map(n=><option key={n} value={n}>{n}%</option>)}
                  </select>
                </label>
                <label className="field">Відступи
                  <select value={style.spacing} onChange={e=>setField('spacing',e.target.value)}>
                    {spacing.map((n,i)=><option key={n} value={n}>{['Вузькі','Стандартні','Широкі'][i]}</option>)}
                  </select>
                </label>
                <button className="btn sm" type="button" onClick={()=>patch({fields:{...d.fields,accent:undefined,scale:undefined,spacing:undefined}},true)}>Скинути стиль</button>
              </div>
            </div>
          </details>
          <label className="field">Заголовок на картинці
            <input readOnly={d.status==='published'} value={d.headline} onChange={(e) => patch({ headline: e.target.value })} />
          </label>
          {!readOnly && canGenerate && <>
            <button type="button" className="btn sm" onClick={suggest} disabled={busy}>{B('titles')}Запропонувати 5 заголовків</button>
            {titles.length>0 && <div style={{display:'grid',gap:8}}>
              <span className="sub">Виберіть заголовок для картинки. Текст поста залишиться без змін.</span>
              {titles.map(t=><button key={t} type="button" className="btn" disabled={busy}
                style={{whiteSpace:'normal',textAlign:'left',height:'auto',padding:10}} onClick={()=>patch({headline:t},true)}>{t}</button>)}
            </div>}
          </>}
          {!['C', 'E', 'G'].includes(d.template) ? (
            <label className="field">Мітка
              <input value={d.tag} onChange={(e) => patch({ tag: e.target.value.toUpperCase() })} placeholder="НОВИНИ" />
            </label>
          ) : null}
          {FIELDS[d.template].map((f) => (
            <label key={f.key} className="field">{f.label}
              <input value={d.fields[f.key] ?? ''} placeholder={f.ph} onChange={(e) => setField(f.key, e.target.value)} />
            </label>
          ))}
          {d.template === 'B' || d.template === 'F' || d.photos.length ? (
            <div className="field">Фото {d.template === 'F' ? '(у колажі перші три)' : '(для картинки береться перше)'}
              <PhotoPicker value={d.photos} onChange={(photos) => patch({ photos }, true)} />
            </div>
          ) : null}
          </div>
          <CardExport key={d.format} id={d.id} format={d.format} version={version} disabled={saving==='saving' || saving==='error'}/>
        </section>

        <section aria-label="Текст посту" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <span className="muted" style={{ fontWeight: 600 }}>Так виглядатиме в Telegram</span>
          <div className="tg">
            <div className="bubble">
              <img src={img} alt="" />
              <div className="t">{tgNodes(d.text)}</div>
            </div>
          </div>
          <label className="field">Текст посту · **жирний**, __курсив__
            <textarea readOnly={readOnly} rows={12} value={d.text} onChange={(e) => patch({ text: e.target.value })} />
          </label>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={copy}>Копіювати текст</button>
            <span className="muted num">{d.text.replace(/\*\*|__/g, '').length} знаків{d.text.length > 1000 ? ' · піде окремим повідомленням під картинкою' : ''}</span>
          </div>

          {!readOnly && canGenerate ? (
            <div className="field">
              <span className="sub">Модель підготує варіант для перегляду. Зміни набудуть чинності після застосування.</span>
              <div className="row">
                <label className="field" style={{flex:'1 1 190px'}}>Формат поста
                  <select value={postFormat} onChange={e=>setPostFormat(Number(e.target.value))}>
                    {postFormats.map(([name],i)=><option value={i} key={name}>{name}</option>)}
                  </select>
                </label>
                <button type="button" className="btn" disabled={busy} onClick={()=>doRewrite(postFormats[postFormat][1])}>Створити варіант</button>
              </div>
              Попросити переписати
              <div className="row" style={{ gap: 8 }}>
                <input className="input" style={{ flex: '1 1 240px' }} value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="Коротше, додай заклик долучитися до команди" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); doRewrite(instr); } }} />
                <button type="button" className="btn" disabled={busy} onClick={() => doRewrite(instr)}>{B('rewrite')}Переписати</button>
              </div>
              <div className="chips">
                {QUICK.map((q) => <button key={q} type="button" className="chip" disabled={busy} onClick={() => doRewrite(q)}>{q}</button>)}
              </div>
              {proposal && <div className="card">
                <b>Запропонована версія · ще не збережено</b>
                <strong>{proposal.headline}</strong>
                <div style={{whiteSpace:'pre-wrap'}}>{proposal.text}</div>
                <span>Шаблон {proposal.template} · {proposal.text.length} знаків</span>
                <div className="row">
                  <button type="button" className="btn pri" disabled={busy} onClick={()=>{patch(proposal,true);setInstr('');}}>Застосувати</button>
                  <button type="button" className="btn sm" disabled={busy} onClick={()=>setProposal(undefined)}>Відхилити</button>
                </div>
              </div>}
            </div>
          ) : null}

          <div className="box" style={{padding:14,display:'grid',gap:12}}>
            <button className="btn sm" type="button" disabled={busy} onClick={()=>history?setHistory(undefined):loadHistory()}>
              {B('history')}{history?'Сховати історію':'Історія версій'}
            </button>
            {history && !history.length && <span className="sub">Попередніх версій поки немає.</span>}
            {history?.map(v=><details key={v.revision}>
              <summary style={{cursor:'pointer'}}>Версія {v.revision+1} · {kyivDateTimeLabel(v.saved_at)}</summary>
              <p className="sub">Перед зміною {v.editor ? '· '+v.editor : ''} · Шаблон {v.content.template} · Фото {v.content.photos.length}</p>
              <strong>{v.content.headline}</strong>
              <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{v.content.text}</p>
              {!readOnly && <button className="btn sm" type="button" disabled={busy} onClick={()=>{
                if (confirm('Відновити текст, картку та фото? Поточна версія залишиться в історії.')) patch(v.content,true);
              }}>Відновити версію</button>}
            </details>)}
            {!!history?.length && history[history.length-1].revision>0 &&
              <button type="button" className="btn sm" disabled={busy} onClick={()=>loadHistory(true)}>Показати старіші</button>}
          </div>
          {d.sources.length > 0 && <FactPanel key={checkText} id={d.id} text={checkText} />}
          <div className="box" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="head-row" style={{ alignItems: 'center' }}>
              <b style={{ fontSize: 16, fontWeight: 600 }}>Погодження і публікація</b>
              <StatusBadge status={d.status} />
            </div>
            {d.status === 'draft' ? (
              <button type="button" className="btn" disabled={busy} onClick={() => setStatus('review', 'Надіслано на погодження')}>{B('review')}Надіслати на погодження</button>
            ) : null}
            {canPublish && d.status === 'review' ? (
              <div className="row" style={{ gap: 8 }}>
                <label className="field" style={{width:'100%'}}>Коментар при поверненні на доопрацювання
                  <textarea rows={2} maxLength={500} value={feedback} disabled={busy}
                    onChange={e=>setFeedback(e.target.value)} placeholder="Що варто змінити?"/>
                </label>
                <button type="button" className="btn pri" disabled={busy} onClick={() => setStatus('approved', 'Погоджено')}>{B('approved')}Погодити</button>
                <button type="button" className="btn" disabled={busy} onClick={() => setStatus('draft', 'Повернуто в чернетки')}>{B('draft')}Повернути на доопрацювання</button>
              </div>
            ) : null}
            {canPublish && d.status === 'scheduled' && d.scheduled_at ? (
              <div className="row" style={{ gap: 8 }}>
                <span className="ok">Вийде {kyivDateTimeLabel(d.scheduled_at)}</span>
                <button type="button" className="btn sm" disabled={busy} onClick={() => setStatus('approved', 'Планування скасовано')}>{B('approved')}Скасувати планування</button>
              </div>
            ) : null}
            {d.status === 'published' ? (
              <span className="sub">
                Вийшов {d.published_at ? kyivDateTimeLabel(d.published_at) : ''}.{' '}
                {d.tg_message_id ? <a href={`https://t.me/${channel}/${d.tg_message_id}`} target="_blank" rel="noopener noreferrer">Відкрити в каналі</a> : null}
              </span>
            ) : !canPublish ? <span className="muted">Погодження та публікація доступні редактору.</span> : (
              <>
                <div className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
                  <label className="field" style={{ flex: '0 1 230px' }}>Коли (за київським часом)
                    <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                  </label>
                  <button type="button" className="btn" disabled={busy || !telegramReady} onClick={() => act('schedule', async () => {
                    const r = await scheduleAction(d.id, when,revision.current,d.status);
                    if (r.ok) setD((x) => ({ ...x, status: 'scheduled', scheduled_at: r.data,delivery:'ready',note:null }));
                    return r;
                  }, 'Заплановано')}>{B('schedule')}{d.status === 'approved' ? 'Запланувати' : 'Погодити й запланувати'}</button>
                  <button type="button" className="btn pri" disabled={busy || !telegramReady} onClick={() => {
                    if (!confirm('Опублікувати пост у канал зараз?')) return;
                    act('publish', async () => {
                      const r = await publishAction(d.id,revision.current,d.status);
                      if (r.ok) setD((x) => ({ ...x, status: 'published', published_at: r.data,delivery:'ready',note:null }));
                      else router.refresh();
                      return r;
                    }, 'Опубліковано в канал');
                  }}>{B('publish')}{d.status === 'approved' || d.status === 'scheduled' ? 'Опублікувати зараз' : 'Погодити й опублікувати'}</button>
                </div>
                {!telegramReady ? <span className="muted">Щоб публікувати з панелі, додайте TELEGRAM_BOT_TOKEN і TELEGRAM_CHANNEL_ID у Vercel. Поки що — скопіюйте текст і завантажте картинку.</span> : null}
              </>
            )}
            {msg ? <span className="ok">{msg}</span> : null}
            {err ? <span className="err">{err}</span> : null}
          </div>
          {role==='admin' && <form action={deleteDraftAction.bind(null, d.id)} onSubmit={(e) => { if (!confirm('Видалити чернетку разом з усіма її версіями назавжди?')) e.preventDefault(); }}>
            <button type="submit" className="btn link danger">Видалити чернетку</button>
          </form>}
        </section>
      </div>
    </>
  );
}
