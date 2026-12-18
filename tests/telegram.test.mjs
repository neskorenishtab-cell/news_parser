import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchChannel, fetchChannels, selectPosts } from '../lib/telegram.ts';

const range = { since: Date.parse('2026-12-11T12:00:00Z'), until: Date.parse('2026-12-18T12:00:00Z') };
function message(id, day, text = 'Новини', channel = 'news_test') {
  return `<div class="tgme_widget_message" data-post="${channel}/${id}">
    <div class="tgme_widget_message_text">${text}</div>
    <a class="tgme_widget_message_date"><time datetime="2026-12-${day}T14:00:00+02:00"></time></a>
  </div>`;
}
const cursor = id => `<a data-before="${id}"></a>`;

test('public history normalizes handles, filters dates, deduplicates and stops at the boundary', async () => {
  const urls = [];
  const result = await fetchChannels(['t.me/News_Test', '@news_test', 'https://t.me/s/news_test'], range, async url => {
    urls.push(url);
    return new Response(urls.length === 1
      ? message(6,19) + message(5,18,'Львів<br>А &amp; Б') + message(4,17,'') + cursor(4)
      : message(5,18,'Львів<br>А &amp; Б') + message(3,11) + message(2,10) + cursor(2));
  });
  assert.deepEqual(urls, ['https://t.me/s/news_test','https://t.me/s/news_test?before=4']);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.posts.length, 2);
  assert.equal(result.posts[0].text, 'Львів\nА & Б');
  assert.equal(result.posts[1].date, '2026-12-11T12:00:00.000Z');
});

test('failure on page two keeps the first page and names the channel', async () => {
  const result = await fetchChannel('news_test', range, async url => url.includes('?')
    ? new Response(null,{status:429}) : new Response(message(5,18) + cursor(5)));
  assert.equal(result.posts.length,1);
  assert.match(result.warnings[0], /@news_test.*частоту/);
});

test('repeated cursor and page limit both report incomplete history', async () => {
  for (const repeated of [true,false]) {
    let n = 0;
    const result = await fetchChannel('news_test',range,async () => {
      const id = 100 - ++n;
      return new Response(message(id,17) + cursor(repeated ? 99 : id));
    });
    assert.equal(n, repeated ? 2 : 8);
    assert.equal(result.warnings.length,1);
  }
});

test('unavailable channels differ from a valid empty period', async () => {
  const result = await fetchChannels(['bad!', 'closed_channel','news_test'], range, async url =>
    new Response(url.endsWith('news_test') ? message(1,10) : '<html></html>'));
  assert.deepEqual(result.posts, []);
  assert.equal(result.warnings.length,2);
  assert.ok(result.warnings.every(w => !w.includes('news_test')));
});

test('topic matches deep in older posts survive the token budget', () => {
  const posts = Array.from({length:80}, (_,i) => ({url:String(i),date:String(999-i),text:'Новини'}));
  posts[78].text = posts[79].text = 'А'.repeat(900) + ' ветеранам ' + 'Б'.repeat(900);
  const selected = selectPosts(posts,'Ветерани',['78']);
  assert.equal(selected.length,60);
  assert.equal(selected[0].url,'79');
  assert.equal(selected[0].text.length,500);
  assert.match(selected[0].text,/ветеранам/);
  assert.ok(!selected.some(p => p.url === '78'));
});
