import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { claim, confirmMissing, duePosts, ensureDelivery, expireDelivery, finishDelivery,
  recordPhoto, schedule, stopDelivery, queueHealth } from '../lib/delivery.ts';
import { publishToChannel, TelegramRejected } from '../lib/telegram.ts';
import { reviewDecision } from '../lib/automation.ts';

const db=new PGlite();
const q=async(strings,...args)=>(await db.query(strings.reduce((s,p,i)=>s+'$'+i+p),args)).rows;
test.before(async()=>{
  await db.exec(`CREATE TABLE drafts(id serial PRIMARY KEY,status text default 'scheduled',revision int default 1,
    scheduled_at timestamptz default now(),published_at timestamptz,updated_at timestamptz,note text,
    tg_message_id bigint,sources jsonb default '[{"url":"a"},{"url":"a"}]');
    CREATE TABLE seen(url text PRIMARY KEY,reason text,at timestamptz default now());`);
  await ensureDelivery(q);
  await ensureDelivery(q);
});
test.after(()=>db.close());
const add=async()=> (await q`INSERT INTO drafts DEFAULT VALUES RETURNING id`)[0].id;
const take=id=>claim(q,id,1,'scheduled',true);

test('Queue health separates delayed, due and unresolved posts without modifying deliveries',async()=>{
  const id=await add();
  assert.deepEqual(await queueHealth(q),{due:1,waiting:0,attention:0});
  const d=await take(id);
  await stopDelivery(q,d,'429',false,600);
  assert.deepEqual(await queueHealth(q),{due:0,waiting:1,attention:0});
  await q`UPDATE drafts SET delivery_at=now() WHERE id=${id}`;
  const next=await take(id);
  await stopDelivery(q,next,'timeout',true);
  assert.deepEqual(await queueHealth(q),{due:0,waiting:0,attention:1});
  assert.equal(await take(id),undefined);
});

test('Only one of manual and scheduled workers claims the same post',async()=>{
  const id=await add();
  const acquired=(await Promise.all([take(id),claim(q,id,1,'scheduled',false)])).filter(Boolean);
  assert.equal(acquired.length,1);
  await assert.rejects(schedule(q,id,1,'scheduled','2099-01-01'));
  await assert.rejects(reviewDecision(q,id,1,'scheduled','approved'));
  await finishDelivery(q,id,acquired[0].delivery_key,123);
  assert.equal((await q`SELECT * FROM seen`).length,1);
  assert.equal(await claim(q,id,1,'published',false),undefined);
  await assert.rejects(finishDelivery(q,id,acquired[0].delivery_key,124));
});

test('Due query excludes future schedules, checks revision and orders oldest first',async()=>{
  const a=await add(), b=await add(), c=await add();
  await q`UPDATE drafts SET scheduled_at=now()-interval '1 hour' WHERE id=${b}`;
  await schedule(q,c,1,'scheduled','2099-01-01');
  assert.deepEqual((await duePosts(q)).map(d=>d.id),[b,a]);
  assert.equal(await take(c),undefined);
  assert.equal(await claim(q,a,0,'scheduled',false),undefined);
  await schedule(q,a,1,'scheduled','2099-01-01');
  assert.equal(await take(a),undefined);
});

test('Rate limits delay retries, preserve photo progress and stop after three attempts',async()=>{
  const id=await add();
  for (let i=1;i<=3;i++) {
    const d=await take(id);
    assert.equal(d.attempts,i);
    if (i===1) await recordPhoto(q,d,55);
    else assert.equal(Number(d.photo_id),55);
    assert.equal(await stopDelivery(q,d,'429',false,900),i===3?'failed':'retry');
    assert.equal(await take(id),undefined);
    if (i<3) {
      assert.ok((await q`SELECT delivery_at>now()+interval '14 minutes' AS delayed FROM drafts WHERE id=${id}`)[0].delayed);
      await q`UPDATE drafts SET delivery_at=now() WHERE id=${id}`;
    }
  }
  await assert.rejects(schedule(q,id,1,'scheduled','2099-01-01'));
  assert.equal(Number((await claim(q,id,1,'scheduled',false)).photo_id),55);
});

test('Lost response requires confirmation, expired locks never auto-send',async()=>{
  const id=await add(), d=await take(id);
  await stopDelivery(q,d,'timeout',true,60);
  assert.equal(await claim(q,id,1,'scheduled',false),undefined);
  await assert.rejects(confirmMissing(q,id,'wrong'));
  await confirmMissing(q,id,d.delivery_key);
  assert.equal(await take(id),undefined);
  const next=await claim(q,id,1,'scheduled',false);
  await q`UPDATE drafts SET delivery_at=now() WHERE id=${id}`;
  await expireDelivery(q);
  assert.equal(await take(id),undefined);
  await assert.rejects(finishDelivery(q,id,d.delivery_key,99,true));
  await finishDelivery(q,id,next.delivery_key,99,true);
  assert.equal((await q`SELECT status FROM drafts WHERE id=${id}`)[0].status,'published');
});

test('An editor can recover a lost photo acknowledgement before resuming',async()=>{
  const id=await add(), job=await take(id);
  await stopDelivery(q,job,'timeout',true);
  await assert.rejects(confirmMissing(q,id,job.delivery_key,-1));
  await confirmMissing(q,id,job.delivery_key,77);
  const resumed=await claim(q,id,1,'scheduled',false);
  assert.equal(Number(resumed.photo_id),77);
  await stopDelivery(q,resumed,'400',false);
  await finishDelivery(q,id,resumed.delivery_key,78,true);
  assert.equal((await q`SELECT status FROM drafts WHERE id=${id}`)[0].status,'published');
});

test('Telegram mock records photo before text, resumes text only, distinguishes unknown response',async t=>{
  process.env.TELEGRAM_BOT_TOKEN='mock';
  process.env.TELEGRAM_CHANNEL_ID='mock';
  const calls=[];
  const responses=[{ok:true,result:{message_id:42}},{ok:false,error_code:429,parameters:{retry_after:125}},
    {ok:true,result:{message_id:43}},{ok:false,error_code:502}];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url.split('/').pop());
    return Response.json(responses.shift());
  });
  const text='x'.repeat(1200);
  await assert.rejects(publishToChannel(new ArrayBuffer(5),text,async id=>calls.push(id)),
    e=>e instanceof TelegramRejected && e.retryAfter===125);
  assert.equal(await publishToChannel(null,text,async()=>assert.fail()),43);
  assert.deepEqual(calls,['sendPhoto',42,'sendMessage','sendMessage']);
  await assert.rejects(publishToChannel(new ArrayBuffer(5),'short',async()=>assert.fail()),e=>!(e instanceof TelegramRejected));
});
