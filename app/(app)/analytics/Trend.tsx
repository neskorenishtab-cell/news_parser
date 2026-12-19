'use client';
import { useState } from 'react';
import type { analytics } from '@/lib/analytics';
import styles from './analytics.module.css';

const metrics={published:'Опубліковано',created:'Створено',found:'Знайдено',calls:'Запити AI',tokens:'Токени'};
type Metric=keyof typeof metrics;
const date=(day:string)=>day.split('-').reverse().join('.');
const num=(n:number)=>n.toLocaleString('uk-UA');

export default function Trend({days}:{days:Awaited<ReturnType<typeof analytics>>['daily']}) {
  const [metric,setMetric]=useState<Metric>('published');
  const [index,setIndex]=useState(days.length-1);
  const peak=Math.max(...days.map(d=>d[metric]));
  const selected=days[index];
  return <section className="card">
    <div className="head-row">
      <h2 className="sec">Динаміка за днями</h2>
      <div className="row">
        {(Object.keys(metrics) as Metric[]).map(m=>
          <button key={m} className={metric===m?'chip on':'chip'} aria-pressed={metric===m}
            onClick={()=>setMetric(m)}>{metrics[m]}</button>)}
      </div>
    </div>
    <div className="head-row" aria-live="polite">
      <span>{date(selected.day)} · {metrics[metric]} <b className={styles.value}>{num(selected[metric])}</b></span>
      <span className="muted">Максимум за день · {num(peak)}</span>
    </div>
    <div className={styles.scroll}>
      <div style={{minWidth:days.length*14}}>
        <div className={styles.plot}>
          {days.map((d,i)=><button key={d.day} aria-pressed={i===index}
            aria-label={date(d.day)+' · '+metrics[metric]+' '+num(d[metric])}
            onFocus={()=>setIndex(i)} onClick={()=>setIndex(i)} onMouseEnter={()=>setIndex(i)}>
            <span style={{height:d[metric]?Math.max(2,d[metric]/peak*100)+'%':'2px'}}/>
          </button>)}
        </div>
        <div className="head-row muted"><span>{date(days[0].day)}</span><span>{date(days[days.length-1].day)}</span></div>
      </div>
    </div>
  </section>;
}
