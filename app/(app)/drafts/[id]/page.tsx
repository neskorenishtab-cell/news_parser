import { notFound } from 'next/navigation';
import { relatedDrafts } from '@/lib/materials';
import { member } from '@/lib/access';
import { getDraft, ensureSchema, sql } from '@/lib/db';
import { expireDelivery } from '@/lib/delivery';
import DeliveryPanel from './DeliveryPanel';
import Editor from './Editor';

export const maxDuration = 300;

export default async function DraftPage({ params }: { params: Promise<{ id: string }> }) {
  await ensureSchema();
  await expireDelivery(sql());
  const d = await getDraft(Number((await params).id));
  if (!d) notFound();
  const {role}=await member();
  if (d.status!=='published' && (d.delivery==='sending' || d.delivery==='check' || d.photo_id))
    return role==='author'? <p>Доставку перевіряє редактор.</p> : <DeliveryPanel draft={d}/>;
  const related=await relatedDrafts(sql(),d.id);
  return <Editor role={role} draft={d} related={related} telegramReady={!!process.env.TELEGRAM_BOT_TOKEN && !!process.env.TELEGRAM_CHANNEL_ID} />;
}
