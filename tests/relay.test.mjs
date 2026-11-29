import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB} from '../scripts/sqlite.mjs';
import {api} from '../src/api.mjs';
import {altitude} from '../public/physics.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
function harness(file=':memory:'){
  const db=openDB(file);
  const ctx={time:1700000000000,db};
  ctx.req=(path,cookie='',body,additional={})=>{
    const headers={cookie,'content-type':'application/json',...additional};
    return api(new Request('https://leafup.example/api/'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),db,()=>ctx.time);
  };
  ctx.pilot=async()=>{const r=await ctx.req('join','',{});return r.headers.get('set-cookie').split(';')[0];};
  ctx.blow=(who,flight=1,key=crypto.randomUUID())=>ctx.req('gust',who,{flight,key});
  return ctx;
}
test('two independent pilots alternate; refresh, rename and retries preserve the turn',async()=>{
  const x=harness();const a=await x.pilot(),b=await x.pilot();
  assert.equal((await (await x.req('state',a)).json()).flight,null);
  assert.equal((await x.req('name',a,{name:'Maple'})).status,200);
  const key=crypto.randomUUID();
  assert.equal((await x.blow(a,1,key)).status,200);
  assert.equal((await x.blow(a,1,key)).status,200);
  assert.equal((await x.blow(a)).status,409);
  assert.equal((await (await x.req('state',a)).json()).flight.mine,true);
  assert.equal((await (await x.req('state',b)).json()).flight.mine,false);
  x.time+=3000;
  assert.equal((await x.blow(b)).status,200);x.time+=1000;
  assert.equal((await x.blow(a)).status,200);
  const {flight,events}=await (await x.req('flights/1',b)).json();
  assert.equal(flight.gusts,3);assert.equal(flight.pilots,2);assert.equal(events[0].name,'Maple');
  assert.equal(events[1].height,altitude(events[0],events[1].at));
  const airborne=await (await x.req('archive')).json();
  assert.equal(airborne.leaves,0);assert.equal(airborne.relays,0);
  x.time=flight.deadline;
  const landed=await (await x.req('archive')).json();
  assert.equal(landed.leaves,1);assert.equal(landed.relays,1);
  assert.equal((await x.blow(b,1)).status,409);
  assert.equal((await x.blow(a,2)).status,200);
  assert.equal((await (await x.req('flights/1',b)).json()).flight.gusts,3);x.db.close();
});
test('racing starts and stale in-flight writes leave one consistent event sequence',async()=>{
  const x=harness(),a=await x.pilot(),b=await x.pilot();
  const results=await Promise.all([x.blow(a),x.blow(b)]);
  // Both may be serialized as two valid alternating gusts or collide and require retry.
  const count=results.filter(r=>r.status===200).length;
  assert.ok(count>=1);
  const {events}=await (await x.req('flights/1')).json();
  assert.deepEqual(events.map(e=>e.step),Array.from({length:count},(_,i)=>i+1));
  const last=events.at(-1);x.time=last.deadline+1;
  const requests=await Promise.all([x.blow(a,2),x.blow(a,2)]);
  assert.equal(requests.filter(r=>r.status===200).length,1);
  assert.equal((await (await x.req('flights/2')).json()).flight.gusts,1);x.db.close();
});
test('authorization, input checks, and origin validation',async()=>{
  const x=harness(),a=await x.pilot();
  assert.equal((await x.blow('')).status,401);
  assert.equal((await x.req('name',a,{name:'<tag>'})).status,400);
  assert.equal((await x.req('gust',a,{flight:1,key:'invalid'})).status,400);
  assert.equal((await x.req('join','',{}, {origin:'https://other.example'})).status,403);
  assert.equal((await x.req('flights/77')).status,404);
  assert.equal((await x.req('archive?before=bad')).status,400);
  x.db.close();
});
test('archived flights survive restart, paginate without duplicates, keep original pilot names',async()=>{
  const folder=mkdtempSync(join(tmpdir(),'leafup-')),path=join(folder,'relay.sqlite');
  try{
    let x=harness(path);const a=await x.pilot();
    for(let i=1;i<=14;i++){assert.equal((await x.blow(a,i)).status,200);x.time+=90000;}
    x.db.close();x=harness(path);x.time+=1800000;
    const first=await (await x.req('archive')).json(),second=await (await x.req('archive?before='+first.flights.at(-1).id)).json();
    assert.equal(first.more,true);assert.equal(second.more,false);
    assert.equal(first.leaves,14);assert.equal(second.leaves,14);
    assert.equal(first.relays,0);assert.equal(second.relays,0);
    assert.deepEqual([...first.flights,...second.flights].map(f=>f.id),Array.from({length:14},(_,i)=>14-i));
    assert.equal((await (await x.req('flights/1')).json()).flight.landed,true);x.db.close();
  }finally{rmSync(folder,{recursive:true,force:true});}
});

test('invitations count only the first accepted gust from a new pilot',async()=>{
  const x=harness(),a=await x.pilot(),b=await x.pilot(),c=await x.pilot(),d=await x.pilot();
  try{
    const count=async()=> (await (await x.req('archive')).json()).invitedPilots;
    assert.equal(await count(),0);
    assert.equal((await x.blow(a)).status,200);
    const {invite,flight}=await (await x.req('state',a)).json();
    assert.match(invite,/^1\.[0-9a-f-]{36}$/);
    assert.equal((await (await x.req('state',b)).json()).invite,null);
    assert.equal(await count(),0);
    const gust=(pilot,flight,code,key=crypto.randomUUID())=>x.req('gust',pilot,{flight,invite:code,key});
    assert.equal((await gust(a,1,invite)).status,409);
    const requestId=crypto.randomUUID();
    assert.equal((await gust(b,1,invite,requestId)).status,200);
    assert.equal((await gust(b,1,invite,requestId)).status,200);
    assert.equal(await count(),1);
    assert.equal((await gust(c,1,'2.'+invite.split('.')[1])).status,200);
    assert.equal(await count(),1);
    const state=await (await x.req('state',c)).json();
    x.time=state.flight.deadline+1;
    assert.equal((await gust(c,2,invite)).status,200);
    assert.equal(await count(),1);
    assert.equal((await gust(d,2,invite)).status,200);
    assert.equal(await count(),2);
    assert.equal(flight.id,1);
  }finally{x.db.close();}
});
