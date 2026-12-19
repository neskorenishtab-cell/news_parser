import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { allowed,accounts,lifetime,login,passwordHash,readSession } from '../lib/auth.ts';
import { audited,ensureAudit,loginAttempt,recentActions } from '../lib/audit.ts';

const env={SESSION_SECRET:'test-only',APP_PASSWORD:'shared-test'};
test('Shared sessions retain the name, expire and require both secrets',async()=>{
  const token=await login('Олена','shared-test',env,0);
  assert.deepEqual(readSession(token,env,1),{name:'Олена',role:'admin',shared:true});
  assert.equal(readSession(token,env,lifetime*1000),null);
  assert.equal(readSession(token+'.extra',env,1),null);
  assert.equal(readSession(token,{...env,APP_PASSWORD:'changed'},1),null);
  assert.equal(await login('abc','shared-test',{APP_PASSWORD:'shared-test'}),null);
});

test('Team mode disables legacy sessions and revoked or changed accounts',async()=>{
  const hash=await passwordHash('test-secret');
  const admin={name:'chief',role:'admin',hash};
  const writer={name:'writer',role:'author',hash};
  const team={...env,TEAM_USERS:JSON.stringify([admin,writer])};
  assert.equal(readSession(await login('writer','shared-test',env),team),null);
  assert.equal(await login('writer','shared-test',team),null);
  const token=await login('Writer','test-secret',team);
  assert.deepEqual(readSession(token,team),{name:'writer',role:'author',shared:false});
  assert.equal(readSession(token,{...env,TEAM_USERS:JSON.stringify([admin])}),null);
  assert.equal(readSession(token,{...env,TEAM_USERS:JSON.stringify([admin,{...writer,role:'editor'}])}),null);
  assert.equal(readSession(token,{...team,SESSION_SECRET:'new'}),null);
  assert.throws(()=>accounts({...env,TEAM_USERS:'[]'}));
  assert.throws(()=>accounts({...env,TEAM_USERS:JSON.stringify([admin,admin])}));
  assert.throws(()=>accounts({...env,TEAM_USERS:JSON.stringify([writer])}));
});

test('Role thresholds protect publishing and administration',()=>{
  for (const [index,role] of ['author','editor','admin'].entries()) {
    assert.equal(allowed(role,'author'),true);
    assert.equal(allowed(role,'editor'),index>=1);
    assert.equal(allowed(role,'admin'),index===2);
  }
});

test('Audit retains identities and outcomes without exception details, login limits expire',async()=>{
  const db=new PGlite();
  const q=async(strings,...args)=>(await db.query(strings.reduce((s,p,i)=>s+'$'+i+p),args)).rows;
  try {
    await ensureAudit(q);
    await ensureAudit(q);
    const member={name:'chief',role:'admin',shared:false};
    await audited(q,member,'ok',1,async()=>true);
    await assert.rejects(audited(q,member,'fail',2,async()=>{throw Error('sensitive')}));
    const rows=await recentActions(q);
    assert.deepEqual(rows.map(r=>[r.actor,r.draft_id,r.outcome]),[['chief',2,'failed'],['chief',1,'ok']]);
    assert.doesNotMatch(JSON.stringify(rows),/sensitive/);
    for (let i=0;i<10;i++) assert.ok(await loginAttempt(q,'writer'));
    assert.equal(await loginAttempt(q,'writer'),false);
    assert.ok(await loginAttempt(q,'other'));
    await q`UPDATE login_limits SET started=now()-interval '5 minutes'`;
    assert.ok(await loginAttempt(q,'writer'));
  } finally {await db.close();}
});
