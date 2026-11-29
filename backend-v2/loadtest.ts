// Run against a dedicated PostgreSQL database ending in _loadtest.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {hash} from 'bcryptjs';
import {randomUUID} from 'node:crypto';
import {postgres} from './database.ts';
import {buildServer} from './app.ts';
import {fixture} from './fixture.ts';
import {occupied} from '../src/scheduling.ts';
import {matchSignature} from '../src/cloud-policy.ts';
if(process.env.ALLOW_REHEARSAL!=='1'||!process.env.DATABASE_URL)throw new Error('Requires ALLOW_REHEARSAL=1 and dedicated DATABASE_URL');
const db=postgres(process.env.DATABASE_URL),database=(await db.query('select current_database() as name,version() as server')).rows[0];
if(!database.name.endsWith('_loadtest')){await db.close();throw new Error('Database name must end in _loadtest');}
await db.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
const {app,store}=await buildServer(db,'isolated-loadtest-'.repeat(4));
const suffix=randomUUID(),event='load-'+suffix,results:any[]=[];
try{
 const state=fixture(256),active=state.schedule!.assignments.filter(occupied);for(const a of active)a.status='playing';
 await store.create(event,state,await hash('rehearsal-event-password',4));await app.listen({host:'127.0.0.1',port:0});
 const address=app.server.address() as any,base='http://127.0.0.1:'+address.port;
 async function post(path:string,body:unknown,headers:any={}){const r=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
 const requests=[];
 for(const a of active){const id='load-'+suffix+'-'+a.sport+a.table;state.schedule!.bindings[id]=[a.sport+':'+a.table];const original='r-'+a.sport+a.table;
  // Preserve fixture referee identity in bindings while giving each test unique accounts.
  await db.query("insert into ops_accounts(id,email,name,role,password_hash) values($1,$2,$1,'referee',$3)",[id,id+'@example.test',await hash('rehearsal-judge-password',4)]);
  await db.query("update ops_events set base=jsonb_set(base,array['schedule','bindings',$2],$3::jsonb) where id=$1",[event,id,JSON.stringify(state.schedule!.bindings[original])]);
  const login=await post('/api/login',{email:id+'@example.test',password:'rehearsal-judge-password'});assert.equal(login.status,200);
  const headers={authorization:'Bearer '+login.body.token},unlock=await post('/api/events/'+event+'/unlock',{password:'rehearsal-event-password'},headers);assert.equal(unlock.status,200);
  requests.push({headers:{...headers,'x-event-grant':unlock.body.grant},body:{requestId:randomUUID(),command:{type:'score',sport:a.sport,match:a.match,signature:matchSignature(state,a.sport,a.match),result:{kind:'played',games:['A'],first:'A',reason:'',referee:'',updatedAt:''}}}});
 }
 const started=performance.now(),responses=await Promise.all(requests.flatMap((r)=>Array.from({length:10},async()=>{const at=performance.now(),out=await post('/api/events/'+event+'/commands',r.body,r.headers);return {...out,elapsed:performance.now()-at};})));
 const times=responses.map(r=>r.elapsed).sort((a,b)=>a-b),snapshot=await store.load(event),counts=(await db.query('select count(*)::int as n from ops_results where event_id=$1',[event])).rows[0].n;
 const report={database:database.server,event,requests:responses.length,concurrency:responses.length,distinctScores:active.length,confirmedRows:counts,version:snapshot.version,failures:responses.filter(r=>r.status!==200).map(r=>r.body),totalMs:Math.round(performance.now()-started),p50Ms:Math.round(times[Math.floor(times.length*.5)]),p95Ms:Math.round(times[Math.floor(times.length*.95)]),note:'HTTP + PostgreSQL on this host; not a promise of deployed WAN latency'};
 await mkdir('output/v2',{recursive:true});await writeFile('output/v2/postgres-loadtest.json',JSON.stringify(report,null,2));console.log(report);
 assert.equal(report.failures.length,0);assert.equal(counts,15);assert.equal(snapshot.version,16);assert.equal((await db.query('select count(*)::int as n from ops_occupants where event_id=$1',[event])).rows[0].n,30);
 results.push(report);
}finally{await app.close();await db.close();}
