import { getSettings } from '@/lib/db';
import { refreshFeeds, refreshTelegram } from '@/lib/feed-store';

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== 'Bearer ' + secret) {
    return new Response('Forbidden', { status: 403 });
  }
  try {
    const settings = await getSettings();
    const until = Date.now();
    // Overlap daily runs to cover up to an hour of scheduler jitter.
    const range = { since: until - 26 * 3600000, until };
    const [rss, telegram] = await Promise.allSettled([
      refreshFeeds(settings.feeds), refreshTelegram(settings.channels, range),
    ]);
    const error = rss.status === 'rejected' || telegram.status === 'rejected';
    const report = {
      rss: rss.status === 'fulfilled' ? rss.value : { error: 'RSS archive unavailable' },
      telegram: telegram.status === 'fulfilled' ? telegram.value : { error: 'Telegram archive unavailable' },
    };
    if (error) console.error('Archive error', report);
    else if (rss.value.failed.length || telegram.value.warnings.length) console.warn('Partial collection', report);
    return Response.json(report, { status: error ? 500 : 200, headers: {'Cache-Control':'no-store'} });
  } catch {
    return Response.json({ error: 'Collection settings unavailable' }, { status: 500 });
  }
}
