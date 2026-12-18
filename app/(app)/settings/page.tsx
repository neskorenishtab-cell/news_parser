import { DEFAULT_SETTINGS, getSettings } from '@/lib/db';
import SettingsClient from './SettingsClient';

export default async function SettingsPage() {
  const s = await getSettings().catch(() => DEFAULT_SETTINGS);
  return <SettingsClient initial={s} />;
}
