import test from 'node:test';
import assert from 'node:assert/strict';
import { cardOptions, exportFormat, sizes, textFields } from '../lib/card-options.ts';

test('Older drafts and malformed styles use the original design',()=>{
  const original={accent:'#F2A94A',scale:100,spacing:64};
  assert.deepEqual(cardOptions({}),original);
  assert.deepEqual(cardOptions({accent:'red',scale:'Infinity',spacing:'-1'}),original);
});

test('Selected styles survive text changes without being part of the AI fields',()=>{
  const fields={accent:'#8FD7FF',scale:'80',spacing:'84',quote:'Вітаємо'};
  assert.deepEqual(cardOptions(fields),{accent:'#8FD7FF',scale:80,spacing:84});
  assert.deepEqual(textFields(fields),{quote:'Вітаємо'});
  assert.equal(fields.scale,'80');
});

test('Only known export sizes can override the publication format',()=>{
  for (const key of Object.keys(sizes)) assert.equal(exportFormat(key,'story'),key);
  for (const key of [null,'','constructor','__proto__','big']) assert.equal(exportFormat(key,'square'),'square');
});
