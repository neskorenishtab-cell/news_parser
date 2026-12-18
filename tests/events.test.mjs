import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupEvents, bundleArticles, urlKey, articleSnapshot, isRevision } from '../lib/events.ts';

const title = 'У Львові відкрили новий центр підтримки ветеранів';
const at = '2026-12-18T10:00:00Z';
function story(host, hour, heading = title) {
  return { title:heading, date:at, summary:'', score:75,
    sources:[{url:'https://'+host+'/news',publishedAt:at.replace('10:', hour+':')}] };
}
const first = story('one.ua','09');
const second = story('two.ua','12','Новий центр підтримки ветеранів відкрили у Львові');
const draft = {...first,id:8,status:'draft',created_at:at};
const group = (items,history=[],seen=new Map()) => groupEvents(items,history,seen);

test('ignore tracking tags and Telegram preview variants but preserve content IDs',()=>{
  assert.equal(urlKey('https://www.one.ua/news/?id=1&utm_medium=test#x'),urlKey('http://one.ua/news?id=1'));
  assert.notEqual(urlKey('https://one.ua/?id=1'),urlKey('https://one.ua/?id=2'));
  assert.equal(urlKey('https://t.me/s/Test/7?single'),urlKey('https://t.me/test/7'));
});

test('retain links in chronological order and remove repeated URLs',()=>{
  const result = group([second, first, story('www.one.ua','10')]);
  assert.equal(result.length,1);
  assert.deepEqual(result[0].sources,[...first.sources,...second.sources]);
  assert.equal(first.sources.length,1);
});

test('changed amounts and negations are separate review candidates',()=>{
  for (const [a,b] of [['10 млн грн','12 млн грн'],['погодили','не погодили']]) {
    const result = group([story('a.ua','10',title+' '+a),story('b.ua','14',title+' '+b)]);
    assert.equal(result.length,2);
    assert.ok(result[0].review);
    assert.ok(result[1].review);
  }
});

test('negation in the summary keeps both reports out of automatic drafts',()=>{
  const result = group([{...first,summary:'Рішення ухвалили'}, {...second,summary:'Рішення не ухвалили'}]);
  assert.equal(result.length,2);
  assert.ok(result.every(g=>g.review));
});

test('different locations or distant dates remain separate',()=>{
  const other = story('other.ua','10',title.replace('Львові','Луцьку'));
  const later = story('later.ua','10');
  later.sources[0].publishedAt='2026-12-25T10:00:00Z';
  assert.equal(group([first,other,later]).length,3);
});

test('match drafts, published stories, and skipped tracking URLs',()=>{
  assert.equal(group([second],[draft])[0].previousId,8);
  assert.ok(group([second],[{...draft,status:'published'}])[0].seen);
  assert.equal(group([first],[],new Map([['https://one.ua/news?utm_content=a','skip']])).length,0);
});

test('RSS groups retain links and detect revisions at the same address',()=>{
  const item = {title, summary:'Виділено 10 млн',published:at,url:first.sources[0].url};
  const updated = {...item,summary:'Виділено 12 млн'};
  const groups = bundleArticles([item,{...item,url:second.sources[0].url},{...updated,url:'https://other.ua/post'}]);
  assert.deepEqual(groups.map(g=>g.length),[2,1]);
  const prev = {...first.sources[0],...articleSnapshot(item)};
  assert.equal(isRevision(item,prev),false);
  assert.equal(isRevision(updated,prev),true);
  const [hit] = group([{...first,sources:[{...prev,...articleSnapshot(updated)}]}],
    [{...draft,sources:[prev],status:'published'}],new Map([[item.url,'used']]));
  assert.equal(hit.seen,false);
  assert.ok(hit.review);
  assert.equal(hit.previousId,8);
});
