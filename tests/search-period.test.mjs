import test from 'node:test';
import assert from 'node:assert/strict';
import { filterSources, inWindow, searchWindow } from '../lib/search-period.ts';

const now = Date.parse('2026-12-18T10:00:00Z');
const range = searchWindow(24, now);
const options = { range, web: true, official: false };
const media = { type: 'media', url: 'https://example.org/news', publishedAt: '2026-12-17T12:00:00+02:00' };

test('Supported windows are exact elapsed hours', () => {
  for (const hours of [1, 6, 24, 72, 168]) {
    assert.equal(searchWindow(hours, now).since, now - hours * 3600000);
  }
  assert.throws(() => searchWindow(0));
});

test('Inclusive boundaries, offsets, stale, future and ambiguous times', () => {
  assert.ok(inWindow(media.publishedAt, range));
  assert.ok(inWindow('2026-12-18T10:00:00Z', range));
  for (const date of ['2026-12-17T09:59:59Z', '2026-12-18T10:00:01Z', '2026-12-18', '2026-12-18T09:00:00', 'bad']) {
    assert.equal(inWindow(date, range), false);
  }
});

test('Web results require a selected source and timestamp', () => {
  const hits = filterSources([media, {...media, type: 'official'}, {...media, publishedAt: ''}, {...media, publishedAt: '2026-12-11T00:00:00Z'}], [], options);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].time, '12:00');
});

test('Telegram requires a matching original and uses its timestamp', () => {
  const tg = { type: 'telegram', url: 'https://t.me/example/1', publishedAt: media.publishedAt };
  const post = { url: tg.url, date: '2026-12-18T09:00:00Z' };
  assert.deepEqual(filterSources([tg], [], options), []);
  assert.equal(filterSources([tg], [post], options)[0].publishedAt, post.date);
  assert.deepEqual(filterSources([tg], [{...post, date: '2026-12-10T09:00:00Z'}], options), []);
});
