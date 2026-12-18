import { getDraft, getSettings, listDrafts, markSeen, updateDraft, type Draft } from './db';
import { renderCard } from './cards';
import { publishToChannel } from './telegram';

export async function publishDraft(d: Draft) {
  const s = await getSettings();
  const png = await (await renderCard(d, s.footer)).arrayBuffer();
  const messageId = await publishToChannel(png, d.text);
  await Promise.all(d.sources.map((x) => markSeen(x.url, 'used')));
  return updateDraft(d.id, { status: 'published', published_at: new Date().toISOString(), tg_message_id: messageId, scheduled_at: d.scheduled_at });
}

export async function publishDue() {
  const due = (await listDrafts({ status: ['scheduled'] })).filter((d) => d.scheduled_at && new Date(d.scheduled_at) <= new Date());
  const out: { id: number; ok: boolean; error?: string }[] = [];
  for (const d of due) {
    try {
      const fresh = await getDraft(d.id);
      if (fresh?.status !== 'scheduled') continue;
      await publishDraft(fresh);
      out.push({ id: d.id, ok: true });
    } catch (e) {
      await updateDraft(d.id, { note: `Не вдалося опублікувати: ${(e as Error).message}` });
      out.push({ id: d.id, ok: false, error: (e as Error).message });
    }
  }
  return out;
}
