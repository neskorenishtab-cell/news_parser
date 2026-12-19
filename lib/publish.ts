import { ensureSchema, getSettings, sql, type Status } from './db';
import { renderCard } from './cards';
import { plainLength, publishToChannel, TelegramRejected } from './telegram';
import { claim, duePosts, expireDelivery, finishDelivery, recordPhoto, stopDelivery } from './delivery';
import { runJob } from './automation';

export async function publishDraft(id:number,revision:number,from:Status,automatic=false) {
  await ensureSchema();
  const q=sql();
  const d=await claim(q,id,revision,from,automatic);
  if (!d) return null;
  let sending=false;
  try {
    if (!d.text.trim() || plainLength(d.text)>4096)
      throw new TelegramRejected('Перевірте довжину тексту. Потрібно від 1 до 4096 символів.');
    const png=d.photo_id ? null : await (await renderCard(d,(await getSettings()).footer)).arrayBuffer();
    sending=true;
    const messageId=await publishToChannel(png,d.text,photo=>recordPhoto(q,d,photo));
    return await finishDelivery(q,id,d.delivery_key!,messageId);
  } catch (error) {
    const rejected=error instanceof TelegramRejected;
    const uncertain=sending && !rejected;
    const reason=rejected ? error.message : uncertain ? 'Доставку не підтверджено. Перевірте канал.' : 'Не вдалося підготувати картку.';
    const state=await stopDelivery(q,d,reason,uncertain,rejected ? error.retryAfter : 60);
    throw new Error(reason+(state==='retry'?' Повтор заплановано.':''));
  }
}

export function publishQueue() {
  return runJob(sql(),'publish',async()=>{
    const published=await publishDue();
    const failed=published.filter(p=>!p.ok).length;
    return {
      body:{published},
      state:failed===0?'ok':failed===published.length?'failed':'warning',
      summary:published.length ? 'Опубліковано — '+(published.length-failed)+' · Помилок — '+failed :
        'Немає постів для відправки',
    };
  });
}

async function publishDue() {
  await ensureSchema();
  await expireDelivery(sql());
  const due=await duePosts(sql());
  const started=Date.now();
  const out: { id: number; ok: boolean; error?: string }[] = [];
  for (const d of due) {
    if (Date.now()-started>150000) break;
    try {
      if (await publishDraft(d.id,d.revision,'scheduled',true)) out.push({ id: d.id, ok: true });
    } catch {
      out.push({ id: d.id, ok: false, error: 'Перевірте стан доставки у чернетці' });
    }
  }
  return out;
}
