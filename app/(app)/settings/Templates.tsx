import { useRef, useState } from 'react';
import type { Settings, Template } from '@/lib/db';
import Icon from '@/components/Icon';
import { useMode } from '@/components/Mode';

const TPL: { id: Template; name: string; when: string }[] = [
  { id: 'A', name: 'Новина', when: 'Звичайні новини без власного фото' },
  { id: 'B', name: 'Новина з фото', when: 'Коли до новини є ваше фото' },
  { id: 'C', name: 'Цитата', when: 'Пряма мова, звернення' },
  { id: 'D', name: 'Анонс', when: 'Подія з датою, часом і місцем' },
  { id: 'E', name: 'Привітання', when: 'Свята й професійні дні' },
  { id: 'F', name: 'Альбом', when: 'Своя подія з 3+ фото' },
  { id: 'G', name: 'Цифра дня', when: 'Коли в новині є сильне число' },
];

const samples: Record<Template, [string,string,string]> = {
  A: ['Простір для ветеранів','У Львові відкрили ветеранський простір','Тут родини військових можуть отримати юридичну консультацію й підтримку психолога.'],
  B: ['Спільне тренування','Відкрите тренування у Львові','Учасники познайомилися з тренерами та обрали заняття на наступний тиждень.'],
  C: ['«Підтримка починається з розмови»','Розмова з волонтеркою','Координаторка розповіла, як команда допомагає родинам військових знайти потрібних фахівців.'],
  D: ['Зустріч із юристом','Запрошуємо на консультацію','У суботу о 12:00 у Львові відповімо на запитання про пільги та документи.'],
  E: ['З Днем волонтера!','Дякуємо волонтерам','Дякуємо всім, хто щодня знаходить час допомогти іншим.'],
  F: ['День громади','Як пройшов день громади','Зібрали світлини нашої зустрічі у Львові.'],
  G: ['120 консультацій','Правова допомога у Львові','За місяць команда провела 120 безкоштовних консультацій для родин військових.'],
};

export default function Templates({value,change,admin}:{
  value: Settings['autoTemplates']; change:(id:Template)=>void; admin:boolean;
}) {
  const [selected,select]=useState<Template>('C');
  const dialog=useRef<HTMLDialogElement>(null);
  const manual=useMode()==='manual';
  const [title,headline,body]=samples[selected];
  const preview=<>
    <h2 className="sec">Приклад допису</h2>
    <p className="sub">Шаблон «{TPL.find(t=>t.id===selected)?.name}» · умовний приклад</p>
    <div className="box sample">
      <div className="sample-art">
        <img src="/logo-light.png" width="82" alt="Захист Держави"/>
        <strong>{title}</strong>
        <b>{selected==='C'?'Олена · волонтерка':'Захист Держави · Львів'}</b>
      </div>
      <div className="sample-body"><b>{headline}</b><p>{body}</p><small>Захист Держави · Львів</small></div>
    </div>
  </>;
  return <div className="template-grid">
    <section>
      <div className="head-row">
        <h2 className="sec">Автовибір шаблонів</h2>
        <b className="template-count">{TPL.filter(t=>value[t.id]).length} із {TPL.length} увімкнено</b>
      </div>
      <p className="sub">Натисніть назву, щоб переглянути приклад.</p>
      {TPL.map(t=><div key={t.id} className={'template-row'+(selected===t.id?' selected':'')}>
        <button type="button" aria-pressed={selected===t.id} onClick={()=>{
          select(t.id);
          if(matchMedia('(max-width:760px)').matches) dialog.current?.showModal();
        }}>
          <span><Icon name={t.id}/></span><span>{t.name}<small>{t.when}</small></span>
        </button>
        <button type="button" disabled={!admin} role="switch" aria-label={'Автовибір — '+t.name}
          aria-checked={value[t.id]} onClick={()=>change(t.id)} />
      </div>)}
      {manual && <p className="sub">У ручному режимі автовибір ШІ не працює.</p>}
    </section>
    <section className="wide-preview" aria-live="polite">{preview}</section>
    <dialog ref={dialog} className="mobile-preview" aria-label="Приклад допису">
      <button className="btn sm" onClick={()=>dialog.current?.close()}>Закрити ×</button>
      {preview}
    </dialog>
  </div>;
}
