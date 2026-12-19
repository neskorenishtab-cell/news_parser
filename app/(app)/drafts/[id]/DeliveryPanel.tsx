'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { Draft } from '@/lib/db';
import { kyivDateTimeLabel } from '@/lib/dates';
import { publishAction, verifyDeliveryAction } from '../../../actions';

export default function DeliveryPanel({draft:d}:{draft:Draft}) {
  const router=useRouter();
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [busy,start]=useTransition();
  const channel=process.env.NEXT_PUBLIC_TELEGRAM_CHANNEL ?? 'zakhyst_lviv';
  function resolve(action:'found'|'missing'|'resume'|'photo') {
    if (!confirm(action==='photo'?'Підтвердити, що є лише фото без тексту?':action==='resume'?'Надіслати лише текст у канал?':action==='found'?
      'Підтвердити наявність повного поста в каналі?':'Ви перевірили канал і повідомлення справді відсутнє?')) return;
    start(async()=>{
      setError('');
      try {
        const result=action==='resume' ? await publishAction(d.id,d.revision,d.status)
          : await verifyDeliveryAction(d.id,d.delivery_key!,action==='found'?Number(message):null,
            action==='photo'?Number(message):undefined);
        if (!result.ok) setError(result.error);
      } catch { setError('Не вдалося отримати результат. Оновіть сторінку.'); }
      router.refresh();
    });
  }
  return <>
    <Link href="/drafts">← До чернеток</Link>
    <h1 className="page-title">{d.headline || d.title}</h1>
    <div className="card">
      <b>{d.delivery==='sending'?'Триває відправка':d.delivery==='retry'?'Заплановано повтор':'Перевірте публікацію'}</b>
      {d.note && <span role="alert">{d.note}</span>}
      {d.photo_id && <span>Фото №{d.photo_id} вже надіслано. Залишився текст.</span>}
      {d.delivery_at && <span>{d.delivery==='retry'?'Наступна спроба не раніше':'Перевірити стан після'} {kyivDateTimeLabel(d.delivery_at)}</span>}
      <a href={`https://t.me/${channel}`} target="_blank" rel="noopener noreferrer">Відкрити канал ↗</a>
      {(d.delivery==='check' || (d.delivery==='failed' && !!d.photo_id)) && <>
        <p>Автоповтор зупинено. Якщо пост уже в каналі, введіть останнє число з посилання на повідомлення з текстом.</p>
        <label className="field">Номер повідомлення
          <input inputMode="numeric" value={message} onChange={e=>setMessage(e.target.value)}/>
        </label>
        <button className="btn pri" disabled={busy || !/^[1-9]\d*$/.test(message)} onClick={()=>resolve('found')}>Позначити опублікованим</button>
        {!d.photo_id && <button className="btn" disabled={busy || !/^[1-9]\d*$/.test(message)} onClick={()=>resolve('photo')}>
          У каналі тільки фото · зберегти його номер
        </button>}
        {d.delivery==='check' && <button className="btn" disabled={busy} onClick={()=>resolve('missing')}>Повідомлення немає · дозволити ручну спробу</button>}
      </>}
      {d.delivery==='failed' && d.photo_id && <button className="btn pri" disabled={busy} onClick={()=>resolve('resume')}>Надіслати тільки текст</button>}
      {error && <span className="err">{error}</span>}
      <button className="btn sm" disabled={busy} onClick={()=>router.refresh()}>Оновити стан</button>
    </div>
    <p style={{whiteSpace:'pre-wrap'}}>{d.text}</p>
  </>;
}
