import { DEFAULT_SETTINGS, getSettings, sql } from '@/lib/db';
import { feedHealth } from '@/lib/archive';
import SettingsClient from './SettingsClient';
import { dailyLimit, totals } from '@/lib/ai-meter';
import { member } from '@/lib/access';

export default async function SettingsPage() {
  const admin=(await member()).role==='admin';
  const s = await getSettings().catch(() => DEFAULT_SETTINGS);
  const health = await Promise.resolve().then(() => feedHealth(sql())).catch(() => null);
  const usage = await Promise.resolve().then(() => totals(sql())).catch(()=>null);
  return <>
    {!admin && <span className="muted">Змінювати налаштування може адміністратор.</span>}
    <div inert={!admin} style={{display:'contents'}}><SettingsClient initial={s} health={health} /></div>
    <section id="ai-usage" style={{display:'grid',gap:12}}>
      <h2 className="sec">Використання AI за сьогодні · Київ</h2>
      <span className="sub">Ранкова добірка · {process.env.MORNING_SEARCH==='rss'?'лише RSS':'змішаний пошук'}. Режим відбору RSS · {process.env.RSS_RANKER || 'local'}.</span>
      {usage ? <div className="grid">
        {(['claude','gemini','ollama'] as const).map(provider=>{
          const row=usage.find(r=>r.provider===provider);
          let limit;
          try { limit=dailyLimit(provider); } catch { return <div className="err" key={provider}>Перевірте ліміт {provider}</div>; }
          return <div key={provider} className="card">
            <b>{provider==='claude'?'Claude':provider==='gemini'?'Gemini':'Ollama · відбір RSS'}</b>
            <span>Запити · {row?.calls ?? 0} {limit===null?'без ліміту застосунку':'з '+limit}</span>
            <span className="sub">Вхідні токени · {(row?.input ?? 0).toLocaleString('uk-UA')}</span>
            <span className="sub">Вихідні токени · {(row?.output ?? 0).toLocaleString('uk-UA')}</span>
            <span className="sub">З кешу · {row?.hits ?? 0} · Помилки · {row?.errors ?? 0}</span>
            {provider==='claude' && <span className="sub">Вебпошуки · {row?.searches ?? 0}</span>}
          </div>;
        })}
      </div> : <span className="err">Статистика недоступна</span>}
      <span className="muted">Ліміти враховують спроби запитів, включно з помилками. Токени враховано за доступними даними провайдерів. Вартість перевіряйте в кабінеті провайдера.</span>
    </section>
  </>;
}
