import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFacts } from '../lib/fact-check.ts';

const url = 'https://example.org/2026/12/20';
const article = body=>({name:'Видання',url,kind:'Стаття',body});
const run = (draft,...texts)=>checkFacts(draft,texts.map(article),[url]);

test('Ukrainian dates, decimals, grouped amounts and percentages',()=>{
  const r = run('**18 грудня 2026** о 12:15 виділили 12,5 млн грн і 10 000 грн. Зміна 25%.',
    '18.12.2026 о 12:15 передбачено 12.5 мільйона гривень і 10 000 гривень. Зміна 25 відсотків.');
  assert.equal(r.findings.length,5);
  assert.ok(r.findings.every(f=>f.matches.length===1));
});

test('a URL does not supply evidence or draft numbers',()=>{
  const r = run('Джерело '+url+' та https://other.ua/40. Сума 20 грн',url);
  assert.deepEqual(r.extraLinks,['https://other.ua/40']);
  assert.equal(r.findings.length,1);
  assert.equal(r.findings[0].matches.length,0);
});

test('negative values do not match opposite signs',()=>{
  const r = run('Зміна −15% і +30%', 'Зміна 15% і -30%');
  assert.equal(r.findings.length,2);
  assert.ok(r.findings.every(f=>!f.matches.length));
});

test('numeric substrings, dates, units and scale differences do not match',()=>{
  const r = run('15 учасників, 45 грн, 50%, 01.12.2026, 5 млн грн',
    '115 учасників, 45 євро, 50 людей, 01.11.2026, 5 тис. грн');
  assert.equal(r.findings.length,5);
  assert.ok(r.findings.every(f=>!f.matches.length));
});

test('show a conflicting amount even with a matching source',()=>{
  const r = run('Громада виділила на підтримку ветеранів 12 млн грн.',
    'Громада виділила на підтримку ветеранів 12 млн грн.',
    'Громада виділила на підтримку ветеранів 15 млн грн.');
  assert.equal(r.findings[0].matches[0].source,0);
  assert.match(r.findings[0].alternatives[0].excerpt,/15 млн/);
});

test('quotes tolerate typography but do not silently accept a changed phrase',()=>{
  const r = run('«Ми підтримуємо сім’ї» та “Програму закрили”', "Ми підтримуємо сім'ї. Програму відкрили.");
  assert.deepEqual(r.findings.map(f=>f.matches.length),[1,0]);
  assert.equal('body' in r.sources[0],false);
});

test('missing evidence, empty claims and explicit size cap',()=>{
  assert.deepEqual(run('Без чисел').findings,[]);
  const many = run(Array.from({length:50},(_,i)=>i+' людей').join(', '));
  assert.equal(many.truncated,true);
  assert.equal(many.findings.length,40);
  assert.equal(many.sources.length,0);
});
