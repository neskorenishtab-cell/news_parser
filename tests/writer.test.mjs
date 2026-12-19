import test from 'node:test';
import assert from 'node:assert/strict';
import {writer,alternative,generateText,newsDraft} from '../lib/writer.ts';

test('No model without explicit opt-in, even with configured keys',()=>{
  const keys={ANTHROPIC_API_KEY:'mock',GEMINI_API_KEY:'mock',GEMINI_MODEL:'test',OLLAMA_MODEL:'local'};
  for (const AI_MODE of [undefined,'manual','typo','auto']) {
    assert.equal(writer({...keys,AI_MODE}),'manual');
    assert.throws(()=>alternative({...keys,AI_MODE}));
  }
  assert.throws(()=>alternative({...keys,AI_MODE:'ollama',VERCEL:'1'}));
  assert.throws(()=>alternative({AI_MODE:'gemini',ANTHROPIC_API_KEY:'mock'}));
});

test('Manual draft preserves the supplied article and attribution',()=>{
  const draft=newsDraft({title:'Львів',summary:'Новини',sources:[{url:'https://example.org'}]});
  assert.equal(draft.headline,'Львів');
  assert.equal(draft.text,'Новини\n\nДжерело: https://example.org');
});

test('Gemini returns only the public response and does not switch providers on quota errors',async()=>{
  const config=alternative({AI_MODE:'gemini',GEMINI_API_KEY:'mock',GEMINI_MODEL:'test'});
  const output=await generateText(config,'input',200,async(url,opts)=>{
    assert.equal(opts.headers.get('x-goog-api-key'),'mock');
    assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'));
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'ignore'},{text:'{}'}]}}]});
  });
  assert.equal(output,'{}');
  let calls=0;
  await assert.rejects(generateText(config,'input',200,async()=>{calls++;return Response.json({},{status:429});}),/Ліміт/);
  assert.equal(calls,1);
});

test('Ollama only uses loopback and rejects truncated output',async()=>{
  const config=alternative({AI_MODE:'ollama',OLLAMA_MODEL:'test',GEMINI_API_KEY:'secret'});
  const output=await generateText(config,'input',200,async(url,opts)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/generate');
    assert.equal(opts.headers.has('x-goog-api-key'),false);
    return Response.json({done:true,response:'{}'});
  });
  assert.equal(output,'{}');
  await assert.rejects(generateText(config,'input',200,async()=>Response.json({done:true,done_reason:'length',response:'{'})));
});
