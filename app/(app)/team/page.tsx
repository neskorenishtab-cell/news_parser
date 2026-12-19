import { notFound } from 'next/navigation';
import { member } from '@/lib/access';
import { accounts, roles } from '@/lib/auth';
import { recentActions } from '@/lib/audit';
import { ensureSchema, sql } from '@/lib/db';
import { kyivDateTimeLabel } from '@/lib/dates';

export default async function TeamPage() {
  const user=await member();
  if (user.role!=='admin') notFound();
  const people=accounts();
  let rows;
  try {
    await ensureSchema();
    rows=await recentActions(sql());
  } catch { return <div className="err">Не вдалося прочитати журнал дій.</div>; }
  return <>
    <h1 className="page-title">Команда та журнал</h1>
    {user.shared ? <div className="card">
      <b>Спільний вхід із правами адміністратора</b>
      <span>Імена в цьому режимі вводять самі учасники. Для персональних ролей налаштуйте TEAM_USERS на сервері.</span>
    </div> : <div className="box">
      {people.map(p=><div className="list-row" key={p.name}><b>{p.name}</b><span>{roles[p.role]}</span></div>)}
    </div>}
    <h2 className="sec">Останні 100 дій</h2>
    <span className="muted">Вхід, погодження, планування, публікації, перевірка доставки, налаштування й видалення. Час за Києвом.</span>
    <div className="box">
      {!rows.length && <div className="list-row">Поки що немає записів.</div>}
      {rows.map(row=><div className="list-row" key={row.id}>
        <div style={{display:'grid',gap:6}}>
          <b>{row.action}{row.draft_id && ' · №'+row.draft_id}</b>
          <span className="muted">{kyivDateTimeLabel(row.happened)} · {row.actor} · {row.shared?'Спільний вхід':roles[row.role]}</span>
        </div>
        <span className={row.outcome==='ok'?'ok':'err'}>{row.outcome==='ok'?'Виконано':row.outcome==='failed'?'Помилка':'Немає підтвердження'}</span>
      </div>)}
    </div>
  </>;
}
