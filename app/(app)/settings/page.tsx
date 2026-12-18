import { DEFAULT_SETTINGS, getSettings, sql } from '@/lib/db';
import { feedHealth } from '@/lib/archive';
import SettingsClient from './SettingsClient';

export default async function SettingsPage() {
  const s = await getSettings().catch(() => DEFAULT_SETTINGS);
  const health = await Promise.resolve().then(() => feedHealth(sql())).catch(() => null);
  return <SettingsClient initial={s} health={health} />;
}
