import { getSettings, DEFAULT_SETTINGS } from '@/lib/db';
import SearchClient from './SearchClient';

export const maxDuration = 300;

export default async function SearchPage() {
  const s = await getSettings().catch(() => DEFAULT_SETTINGS);
  return <SearchClient topics={s.topics} channels={s.channels.length} feeds={s.feeds.length} />;
}
