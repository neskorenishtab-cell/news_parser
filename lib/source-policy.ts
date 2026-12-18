import type { FeedHealth } from './archive';

export const intervals = [
  [0, 'Кожен запуск'], [15, '15 хв'], [30, '30 хв'], [60, '1 год'],
  [180, '3 год'], [360, '6 год'], [720, '12 год'], [1440, '24 год'],
] as const;

export function channelKey(handle: string) {
  return 'https://t.me/s/' + handle.toLowerCase();
}

export function intervalFor(value: number | undefined) {
  return intervals.find(([n]) => n === value)?.[0] ?? 0;
}

export function dueSources(keys: string[], minutes: Record<string, number>, health: FeedHealth[], now: number) {
  const latest = new Map(health.map(h => [h.url, h]));
  return keys.filter(key => {
    const wait = intervalFor(minutes[key]);
    const last = latest.get(key);
    if (!wait || !last || last.count === null) return true;
    const elapsed = now - Date.parse(last.checked);
    // A check generally finishes a few seconds after the scheduled minute.
    return !Number.isFinite(elapsed) || elapsed < 0 || elapsed >= wait * 60000 - 30000;
  });
}
