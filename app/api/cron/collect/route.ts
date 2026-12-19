import { getSettings, sql } from '@/lib/db';
import { feedHealth } from '@/lib/archive';
import { channelKey, dueSources } from '@/lib/source-policy';
import { channelHandle } from '@/lib/telegram';
import { refreshFeeds, refreshTelegram } from '@/lib/feed-store';
import { monitored } from '@/lib/automation';

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== 'Bearer ' + secret) {
    return new Response('Forbidden', { status: 403 });
  }
  return monitored(sql(),'collect',async()=>{
    const settings = await getSettings();
    const until = Date.now();
    const health = await feedHealth(sql());
    const channels = settings.channels.map(channelHandle);
    const due = new Set(dueSources([...settings.feeds, ...channels.map(channelKey)], settings.intervals, health, until));
    // Overlap daily runs to cover up to an hour of scheduler jitter.
    const range = { since: until - 26 * 3600000, until };
    const [rss, telegram] = await Promise.allSettled([
      refreshFeeds(settings.feeds.filter(url => due.has(url))),
      refreshTelegram(channels.filter(handle => due.has(channelKey(handle))), range),
    ]);
    const error = rss.status === 'rejected' || telegram.status === 'rejected';
    const report = {
      skipped: settings.feeds.length + channels.length - due.size,
      rss: rss.status === 'fulfilled' ? rss.value : { error: 'RSS archive unavailable' },
      telegram: telegram.status === 'fulfilled' ? telegram.value : { error: 'Telegram archive unavailable' },
    };
    if (error) console.error('Archive error', report);
    else if (rss.value.failed.length || telegram.value.warnings.length) console.warn('Partial collection', report);
    const warnings = (rss.status==='fulfilled' ? rss.value.failed.length : 0)
      + (telegram.status==='fulfilled' ? telegram.value.warnings.length : 0);
    const changed = (rss.status==='fulfilled' ? rss.value.changed : 0)
      + (telegram.status==='fulfilled' ? telegram.value.changed : 0);
    return {
      body:report, state:error?'failed':warnings?'warning':'ok',
      summary:[
        rss.status==='rejected' && 'Збій архіву RSS',
        telegram.status==='rejected' && 'Збій архіву Telegram',
        'Додано або оновлено — '+changed,
        'Пропущено за інтервалом — '+report.skipped,
        warnings && 'Попереджень джерел — '+warnings,
      ].filter(Boolean).join(' · '),
    };
  });
}
