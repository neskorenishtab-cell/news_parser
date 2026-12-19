import Link from 'next/link';
import { analytics, estimate, periods } from '@/lib/analytics';
import { ensureMeter, dailyLimit, totals } from '@/lib/ai-meter';
import { ensureSchema, sql } from '@/lib/db';
import { feeds } from '@/lib/feed-catalog';
import Trend from './Trend';
import styles from './analytics.module.css';

const num=(n:number)=>n.toLocaleString('uk-UA');
const percent=(n:number,total:number)=>total?(100*n/total).toLocaleString('uk-UA',{maximumFractionDigits:1})+'%':'—';
const usd=(n:number|null)=>n===null?'—':n.toLocaleString('uk-UA',{minimumFractionDigits:2,maximumFractionDigits:6});
const tasks:Record<string,string>={rank:'Відбір RSS',search:'Пошук',write:'Написання',review:'Перевірка',headlines:'Заголовки'};

export default async function AnalyticsPage({searchParams}:{searchParams:Promise<{days?:string}>}) {
  const requested=Number((await searchParams).days);
  const days=periods.includes(requested)?requested:7;
  let data,today;
  try {
    await ensureSchema();
    await ensureMeter(sql());
    [data,today]=await Promise.all([analytics(sql(),days),totals(sql())]);
  } catch {
    return <div className="err" role="alert">Не вдалося отримати аналітику. Перевірте підключення до бази даних.</div>;
  }
  const {daily,sources,models}=data;
  const sum=(key:Exclude<keyof typeof daily[number],'day'>)=>daily.reduce((n,d)=>n+d[key],0);
  const found=sum('found');
  const searches=sum('searches');
  const calls=sum('calls');
  const hits=models.reduce((n,m)=>n+m.hits,0);
  const errors=models.reduce((n,m)=>n+m.errors,0);
  let rates:unknown;
  try {rates=JSON.parse(process.env.AI_RATES_USD || '{}');} catch {rates=null;}
  const amounts=models.map(row=>estimate(row,rates));
  const totalCost=models.length && amounts.every(n=>n!==null)
    ? amounts.reduce<number>((n,v)=>n+(v??0),0) : null;
  const cards=[
    ['Результатів пошуку',found],['Створено постів',sum('created')],
    ['Опубліковано',sum('published')],['Запитів AI',calls],['Відомих токенів',sum('tokens')],
  ] as const;
  const signals=[
    ['Кілька посилань',sum('multi'),found],['Відомі редакції',sum('repeated'),found],
    ['Потребують перевірки',sum('review'),found],['Пошуки без результатів',sum('empty'),searches],
  ] as const;
  return <>
    <div className="head-row">
      <div><h1 className="page-title">Аналітика редакції</h1>
        <span className="muted">{data.first} — {data.last} · Київ, включно із сьогодні</span>
      </div>
      <div className="row">
        {periods.map(n=><Link key={n} href={'/analytics?days='+n} aria-current={days===n?'page':undefined}
          className={days===n?'btn sm on':'btn sm'}>{n===1?'Сьогодні':n+' днів'}</Link>)}
      </div>
    </div>
    <div className="kpis">{cards.map(([label,n])=><div key={label} className="kpi">
      <span>{label}</span><b style={{overflowWrap:'anywhere'}}>{num(n)}</b>
    </div>)}</div>
    <span className="muted">Пости всіх типів враховано за датами створення й публікації окремо. Видалені чернетки не враховано.</span>
    {days>1 && <Trend key={days} days={daily}/>}
    <section className="card">
      <div className="head-row"><h2 className="sec">Якість відбору</h2><span>Пошуків · {num(searches)}</span></div>
      {searches ? <div className={styles.signals}>{signals.map(([label,n,total])=>
        <div key={label}>
          <span>{label}</span>
          <div className="head-row"><b className={styles.value}>{percent(n,total)}</b><span className="muted">{num(n)} з {num(total)}</span></div>
          <div className={styles.track}><div style={{width:(total?n/total*100:0)+'%'}}/></div>
        </div>)}</div> : <span>За цей період немає записаних пошуків.</span>}
      <span className="muted">Ручний пошук і ранкова добірка після групування. Повторні появи враховано. Ознаки можуть збігатися, а кілька посилань можуть вести до передруків. Облік починається після оновлення.</span>
    </section>
    <section className="card">
      <div className="head-row"><h2 className="sec">Джерела в публікаціях</h2><Link href="/settings#channels">Джерела →</Link></div>
      {sources.length ? <div className={styles.scroll}><table className={styles.table}>
        <thead><tr><th>Джерело</th><th>В архіві</th><th>У постах усіх статусів</th><th>В опублікованих</th><th>Частка від архіву</th></tr></thead>
        <tbody>{sources.map(s=><tr key={s.origin}>
          <th>{feeds.find(f=>f.url===s.origin)?.name ?? s.origin}</th>
          <td>{num(s.articles)}</td><td>{num(s.used)}</td><td>{num(s.published)}</td>
          <td><b>{percent(s.published,s.articles)}</b><div className={styles.track}><div style={{width:100*s.published/s.articles+'%'}}/></div></td>
        </tr>)}</tbody>
      </table></div> : <span>В архіві за цей період немає матеріалів RSS або Telegram.</span>}
      <span className="muted">Для кожного джерела взято унікальні URL матеріалів за датою виходу. Показано, скільки з них редакція використала до сьогодні за точним збігом посилання. Спільний URL може бути у кількох джерелах.</span>
    </section>
    <section className="card">
      <div className="head-row"><h2 className="sec">Використання AI</h2><span>Оцінка, USD · <b>{usd(totalCost)}</b></span></div>
      <div className="row">
        <span>Повторно використано · {num(hits)} ({percent(hits,calls+hits)})</span>
        <span>Помилок · {num(errors)}</span>
      </div>
      {models.length ? <div className={styles.scroll}><table className={styles.table}>
        <thead><tr><th>Модель і завдання</th><th>Запити</th><th>Кеш</th><th>Помилки</th><th>Вхід</th><th>Вихід</th><th>Вебпошуки</th><th>USD ≈</th></tr></thead>
        <tbody>{models.map((m,i)=><tr key={JSON.stringify([m.provider,m.model,m.task])}>
          <th>{m.model ?? 'Модель невідома'}<div className="muted">{m.provider}{m.task && ' · '+(tasks[m.task]??m.task)}</div></th>
          <td>{num(m.calls)}</td><td>{num(m.hits)}</td><td>{num(m.errors)}</td>
          <td>{num(m.input)}</td><td>{num(m.output)}</td><td>{num(m.searches)}</td><td>{usd(amounts[i])}</td>
        </tr>)}</tbody>
      </table></div> : <span>За цей період немає записів про використання AI.</span>}
      <span className="muted">Вхід і вихід у токенах за доступними даними. Старі лічильники без моделі виділені окремо. «—» означає, що бракує даних або тарифу. Оцінка за поточними тарифами сервера може відрізнятися від рахунку.</span>
      {rates===null && <span className="err">Перевірте формат AI_RATES_USD.</span>}
      <b>Денні ліміти сьогодні</b>
      <div className="row">{(['claude','gemini'] as const).map(provider=>{
        const count=today.find(t=>t.provider===provider)?.calls??0;
        let limit;
        try {limit=dailyLimit(provider);} catch {return <span className="err" key={provider}>{provider} · перевірте ліміт</span>;}
        return <span key={provider} className={limit!==null && count>=limit?'err':''}>
          {provider==='claude'?'Claude':'Gemini'} · {num(count)} {limit===null?'без ліміту застосунку':limit===0?'· вимкнено':'з '+num(limit)}
        </span>;
      })}</div>
    </section>
  </>;
}
