import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, editorialRank, validWeights } from '../lib/editorial.ts';
import { channelKey, dueSources } from '../lib/source-policy.ts';
import { fetchChannels } from '../lib/telegram.ts';

const now = Date.parse('2026-12-18T12:00:00Z');
const date = new Date(now).toISOString();
const tg = channelKey('Sample');
const settings = {feedTrust:{[tg]:80, rss:90}, weights:defaults};
const story = {title:'Львів', summary:'Виплати ветеранам', score:100, region:'',
  sources:[{url:'https://example.org/a', feed:'rss',publishedAt:date}]};
const only = key => Object.fromEntries(Object.keys(defaults).map(k=>[k,Number(k===key)]));

test('individual collection intervals skip recent successes and retry failures', () => {
  const checks = ['a','b',tg].map(url=>({url,checked:date,count:url==='b'?null:0}));
  const wait = {a:60,b:60,[tg]:15,c:60};
  assert.deepEqual(dueSources(['a','b',tg,'c'],wait,checks,now+900000),['b',tg,'c']);
  assert.deepEqual(dueSources(['a'],wait,checks,now+3600000),['a']);
  assert.deepEqual(dueSources(['a'],{},checks,now),['a']);
});

test('channel health distinguishes silence and failure', async () => {
  const html = '<div class="tgme_widget_message" data-post="quiet/1"><a class="tgme_widget_message_date"><time datetime="2025-01-01T10:00:00Z"></time></a></div>';
  const {checks} = await fetchChannels(['quiet','failed'],{since:now-100,until:now},
    async url=>url.endsWith('quiet') ? new Response(html) : new Response(null,{status:403}));
  assert.equal(checks.find(c=>c.handle==='quiet').count,0);
  assert.equal(checks.find(c=>c.handle==='failed').count,null);
});

test('weighted rank explains the total and respects the local preference', () => {
  const national = {...story,title:'Україна'};
  const results = editorialRank([national,story],settings,now,true);
  assert.equal(results[0].title,'Львів');
  assert.equal(results[0].score-results[1].score,20);
  assert.equal(Math.round(results[0].breakdown.reduce((n,b)=>n+b.points,0)),results[0].score);
  assert.equal(editorialRank([national,story],settings,now,false)[0].title,'Україна');
});

test('source coverage counts a domain once and treats distinct Telegram channels separately', () => {
  const score = sources => editorialRank([{...story,sources}],{...settings,weights:only('coverage')},now,true)[0].score;
  const sources = [...story.sources,{url:'https://www.example.org/b'}];
  assert.equal(score(sources),0);
  sources.push({url:'https://t.me/sample/1'},{url:'https://t.me/sample/2'});
  assert.equal(score(sources),50);
  assert.equal(score([...sources,{url:'https://t.me/another/1'}]),100);
});

test('custom weights normalize, validate and read channel trust', () => {
  assert.throws(()=>validWeights(only('none')));
  assert.equal(validWeights({trust:900}).trust,100);
  assert.equal(validWeights({trust:-5}).trust,0);
  const channel = {...story,sources:[{url:'https://t.me/Sample/1'}]};
  const ranked = editorialRank([channel,story],{...settings,weights:only('trust')},now,true);
  assert.deepEqual(ranked.map(r=>r.score),[90,80]);
});

test('freshness halves in 24 hours', () => {
  const [hit] = editorialRank([story],{...settings,weights:only('freshness')},now+86400000,true);
  assert.equal(hit.score,50);
});
