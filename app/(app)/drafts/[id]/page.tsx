import { notFound } from 'next/navigation';
import { getDraft } from '@/lib/db';
import Editor from './Editor';

export const maxDuration = 300;

export default async function DraftPage({ params }: { params: Promise<{ id: string }> }) {
  const d = await getDraft(Number((await params).id));
  if (!d) notFound();
  return <Editor draft={d} telegramReady={!!process.env.TELEGRAM_BOT_TOKEN && !!process.env.TELEGRAM_CHANNEL_ID} />;
}
