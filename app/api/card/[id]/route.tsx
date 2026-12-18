import { getDraft, getSettings } from '@/lib/db';
import { renderCard } from '@/lib/cards';
import { exportFormat } from '@/lib/card-options';

export const runtime = 'nodejs';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const d = await getDraft(Number(id));
  if (!d) return new Response('Не знайдено', { status: 404 });
  const url = new URL(req.url);
  const fmt = exportFormat(url.searchParams.get('fmt'), d.format);
  const s = await getSettings();
  const img = await renderCard(d, s.footer, fmt);
  const headers = new Headers(img.headers);
  headers.set('cache-control', 'private, max-age=60');
  if (url.searchParams.get('download')) headers.set('content-disposition', `attachment; filename="zakhyst-${d.id}-${fmt ?? d.format}.png"`);
  return new Response(img.body, { headers });
}
