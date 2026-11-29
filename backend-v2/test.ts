import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {hash} from 'bcryptjs';
import {testDatabase} from './test-db.ts';
import {buildServer} from './app.ts';
import {Store} from './store.ts';
import {AudioQueue} from './audio.ts';
import {allocate,defaultRuntime,manualAssign,candidates,audioJobs,submitScore} from '../src/runtime-v2.ts';
import {emptyState,emptyTournament,buildBracket,setResult} from '../src/engine.ts';
import {defaultEvent} from '../src/event-settings.ts';
import {prepareDraw,emptySchedule,tableKey,occupied} from '../src/scheduling.ts';
import {matchSignature} from '../src/cloud-policy.ts';
import {fixture} from './fixture.ts';

test('调度优先未开赛首轮，绕过休息和兼项冲突填空桌，人工换桌保护已开赛和裁判覆盖',()=>{
 const settings=defaultRuntime();let s=fixture(64);const first=s.schedule!.assignments.find(a=>a.sport==='gomoku')!;const oldSeeds=JSON.stringify(s.tournaments.gomoku.seeds);s.tournaments.gomoku=setResult(s.tournaments.gomoku,first.match,{kind:'played',games:['A'],first:'A',reason:'',referee:'test',updatedAt:new Date(2000).toISOString()});s=allocate(s,settings,2000);assert.equal(s.schedule!.assignments.filter(occupied).length,15);assert.ok(s.schedule!.assignments.filter(occupied).every(a=>a.match.startsWith('R1-')));assert.equal(JSON.stringify(s.tournaments.gomoku.seeds),oldSeeds);
 s.schedule!.running=false;const call=s.schedule!.assignments.find(a=>a.sport==='gomoku'&&occupied(a))!;const vacant=s.schedule!.counts.gomoku+1;s.schedule!.counts.gomoku=vacant;s.schedule!.bindings.extra=[tableKey('gomoku',vacant)];const moved=manualAssign(s,settings,'gomoku',call.match,vacant,3000);assert.equal(moved.schedule!.assignments.find(a=>a.id===call.id)!.status,'cancelled');assert.equal(moved.schedule!.assignments.at(-1)!.table,vacant);assert.equal(moved.schedule!.assignments.filter(a=>a.match===call.match&&occupied(a)).length,1);moved.schedule!.assignments.at(-1)!.status='playing';assert.throws(()=>manualAssign(moved,settings,'gomoku',call.match,call.table,4000),/已开赛/);
});
test('15名裁判同时提交不同棋盘、重复请求、同场冲突和越权均不丢成绩',async()=>{
 const db=await testDatabase(),{app,store}=await buildServer(db,'test-secret-'.repeat(4));try{
  const s=fixture();const active=s.schedule!.assignments.filter(occupied);for(const a of active)a.status='playing';
  await store.create('load-test',s,await hash('event-password',4));const requests=[];for(const a of active){const id='r-'+a.sport+a.table;await db.query("insert into ops_accounts(id,email,name,role,password_hash) values($1,$2,$3,'referee',$4)",[id,id+'@test.local',id,await hash('judge-password',4)]);const login=await app.inject({method:'POST',url:'/api/login',payload:{email:id+'@test.local',password:'judge-password'}});assert.equal(login.statusCode,200,login.body);const token=login.json().token;const unlock=await app.inject({method:'POST',url:'/api/events/load-test/unlock',headers:{authorization:'Bearer '+token},payload:{password:'event-password'}});const command={type:'score',sport:a.sport,match:a.match,signature:matchSignature(s,a.sport,a.match),result:{kind:'played',games:['A'],first:'A',reason:'',referee:'spoofed',updatedAt:new Date().toISOString()}};requests.push({method:'POST' as const,url:'/api/events/load-test/commands',headers:{authorization:'Bearer '+token,'x-event-grant':unlock.json().grant},payload:{requestId:randomUUID(),command}});}
  const start=performance.now(),responses=await Promise.all(requests.map(r=>app.inject(r)));for(const r of responses)assert.equal(r.statusCode,200,r.body);const snap=await store.load('load-test');assert.equal(Object.values(snap.state.tournaments).reduce((n,t)=>n+Object.keys(t.results).length,0),15);assert.ok(Object.values(snap.state.tournaments).flatMap(t=>Object.values(t.results)).every(r=>r.referee.startsWith('r-')));
  const repeat=await app.inject(requests[0]);assert.deepEqual(repeat.json(),responses[0].json());const conflict=await app.inject({...requests[0],payload:{...requests[0].payload,requestId:randomUUID()}});assert.equal(conflict.statusCode,400);const unauth=await app.inject({...requests[0],payload:{requestId:randomUUID(),command:{...requests[1].payload.command}}});assert.equal(unauth.statusCode,400);console.log('15 concurrent API submissions (embedded PostgreSQL, functional verification only):',Math.round(performance.now()-start),'ms');
  assert.equal((await db.query('select count(*)::int as n from ops_results')).rows[0].n,15);assert.equal((await db.query('select count(*)::int as n from ops_occupants')).rows[0].n,30);
 }finally{await app.close();await db.close();}
});
test('播报单通道、只播开启之后BO3结果、播放后间隔、租约过期不重复、人工选择历史记录',async()=>{
 const db=await testDatabase(),store=new Store(db),audio=new AudioQueue(store),s=fixture(8),settings=defaultRuntime();s.schedule!.running=false;settings.resultsEnabled=true;settings.callsEnabled=true;settings.autoResultAfter=Date.now();await store.create('voice',s,'unused',settings);try{
  // Imported calls are retained for manual playback and never replayed automatically.
  assert.equal((await audio.claim('voice',randomUUID()) as any).job,undefined);const old=(await db.query("select id from ops_audio where kind='call' limit 1")).rows[0];await db.query("update ops_audio set body=jsonb_set(body,'{text}',$2::jsonb) where id=$1",[old.id,JSON.stringify('旧版叫号：下一场、轮次、赛制和准备比赛等长句')]);const owner=randomUUID();const one=await audio.claim('voice',owner,old.id) as any;assert.ok(one.job);assert.ok(!/下一场|赛制|准备比赛/.test(one.job.text));assert.ok(one.job.text.includes('号桌'));const blocked=await audio.claim('voice',randomUUID());assert.equal((blocked as any).job,undefined);assert.equal((await audio.claim('voice',owner) as any).id,one.id);
  await assert.rejects(audio.action('voice','wrong',one.id,one.token,'complete'),/租约/);await audio.action('voice',owner,one.id,one.token,'complete');assert.ok((await audio.claim('voice',owner) as any).nextAt);
  await db.query("update ops_channels set next_at=now()-interval '1 second'");const two=await audio.claim('voice',owner,old.id) as any;await db.query("update ops_audio set lease_until=now()-interval '1 second' where id=$1",[two.id]);await audio.claim('voice',randomUUID());assert.equal((await db.query('select status from ops_audio where id=$1',[two.id])).rows[0].status,'failed');assert.equal((await store.load('voice')).settings.callsEnabled,false);assert.equal((await store.load('voice')).settings.resultsEnabled,false);
  let played=s;const games=buildBracket(s.tournaments.gomoku).flat().filter(m=>m.ready);for(const m of games)played.tournaments.gomoku=setResult(played.tournaments.gomoku,m.id,{kind:'played',games:m.bestOf===3?['A','A']:['A'],first:'A',reason:'',referee:'test',updatedAt:new Date(Date.now()-10000).toISOString()});
  const jobs=audioJobs(played).filter(j=>j.kind==='result');assert.ok(jobs.length);await db.transaction(q=>store.syncAudio(q,'voice',played,settings));const historical=await audio.claim('voice',randomUUID()) as any;assert.equal(historical.job,undefined,'enabling excludes earlier scores');
  const bo1=fixture(64);for(const a of bo1.schedule!.assignments){bo1.tournaments[a.sport]=setResult(bo1.tournaments[a.sport],a.match,{kind:'played',games:['A'],first:'A',reason:'',referee:'t',updatedAt:new Date().toISOString()});}assert.equal(audioJobs(bo1).filter(j=>j.kind==='result').length,0);
 }finally{await db.close();}
});

test('每次开启成绩队列都以服务器当前时间划界；旧积压可手动选，不会重新进入自动队列',async()=>{
 const db=await testDatabase(),{app,store,audio}=await buildServer(db,'cutoff-test-'.repeat(4));try{
  await db.query("insert into ops_accounts(id,email,name,role,password_hash) values('admin','cutoff@example.test','管理员','superadmin',$1)",[await hash('admin-password',4)]);
  const login=await app.inject({method:'POST',url:'/api/login',payload:{email:'cutoff@example.test',password:'admin-password'}}),headers={authorization:'Bearer '+login.json().token};
  const s=fixture(8);s.schedule!.running=false;await store.create('cutoff',s,await hash('event-password',4));
  async function cmd(command:any){const r=await app.inject({method:'POST',url:'/api/events/cutoff/commands',headers,payload:{requestId:randomUUID(),command:{...command,password:'event-password',reason:'测试开启时点'}}});assert.equal(r.statusCode,200,r.body);}
  async function score(id:string){const snap=await store.load('cutoff');await cmd({type:'score',sport:'gomoku',match:id,signature:matchSignature(snap.state,'gomoku',id),result:{kind:'played',games:['A','A'],first:'A',referee:'',reason:'',updatedAt:''}});}
  const matches=buildBracket(s.tournaments.gomoku).flat().filter(m=>m.ready);await score(matches[0].id);
  await cmd({type:'settings',settings:{...defaultRuntime(),resultsEnabled:true}});
  const history=await app.inject({url:'/api/events/cutoff/backups',headers});assert.equal(history.statusCode,200);const historicalBackup=await app.inject({url:'/api/events/cutoff/backups/'+history.json()[0].id,headers});assert.equal(historicalBackup.statusCode,200);const {parseEmergency}=await import('../src/emergency-v2.ts');assert.equal((await parseEmergency(historicalBackup.body)).version,1);
  const first=(await store.load('cutoff')).settings.autoResultAfter!;assert.ok(first>0);assert.equal((await audio.claim('cutoff',randomUUID()) as any).job,undefined);
  await new Promise(r=>setTimeout(r,5));await score(matches[1].id);const owner=randomUUID(),newResult=await audio.claim('cutoff',owner) as any;assert.equal(newResult.job.kind,'result');assert.equal(newResult.job.match,matches[1].id);await audio.action('cutoff',owner,newResult.id,newResult.token,'complete');
  await cmd({type:'settings',settings:defaultRuntime()});await score(matches[2].id);await new Promise(r=>setTimeout(r,5));
  await cmd({type:'settings',settings:{...defaultRuntime(),resultsEnabled:true}});const second=(await store.load('cutoff')).settings.autoResultAfter!;assert.ok(second>first);await db.query("update ops_channels set next_at=now()-interval '1 second'");assert.equal((await audio.claim('cutoff',randomUUID()) as any).job,undefined,'关闭期间成绩不会补播');
  const historical=(await db.query("select id from ops_audio where event_id='cutoff' and kind='result' and body->>'match'=$1",[matches[2].id])).rows[0];assert.ok((await audio.claim('cutoff',randomUUID(),historical.id) as any).job,'历史成绩可手动选择');
 }finally{await app.close();await db.close();}
});
test('应急备份可重复导出并校验损坏，离线续赛保留签位、比分、棋盘和逐条日志',async()=>{
 const {emergencyPackage,parseEmergency,emergencyReport}=await import('../src/emergency-v2.ts'),state=fixture(8);
 const p=await emergencyPackage({eventId:'backup',version:7,state,settings:defaultRuntime(),lastSyncedAt:new Date().toISOString(),offlineCommands:[]});
 assert.equal((await parseEmergency(JSON.stringify(p))).version,7);
 const next=await emergencyPackage({...p,offlineCommands:[{type:'score',match:'R1-M1'}]});assert.equal((await parseEmergency(JSON.stringify(next))).offlineCommands.length,1);
 const altered=JSON.parse(JSON.stringify(next));altered.state.event.name='changed';await assert.rejects(parseEmergency(JSON.stringify(altered)),/校验/);
 const report=emergencyReport(next);assert.ok(report.sections.every(s=>s.columns.includes('人工记录 / 签字')));assert.equal(JSON.stringify(next.state.tournaments.gomoku.seeds),JSON.stringify(state.tournaments.gomoku.seeds));
});
test('跨项目占桌按学号互斥，休息从上场结束计算，等待原因明确',()=>{
 const settings=defaultRuntime();let state=fixture(64);state.schedule!.running=false;state.event!.restMinutes=3;
 const first=state.schedule!.assignments.find(a=>a.sport==='gomoku')!,identity=state.tournaments.gomoku.players.find(p=>p.id===first.players[0])!.studentId;
 const future=candidates(state,settings).find(r=>r.sport==='junqi'&&r.match.ready&&!r.reason)!;const player=state.tournaments.junqi.players.find(p=>p.id===future.match.a.id)!;player.studentId=identity;
 assert.equal(candidates(state,settings,2000).find(r=>r.sport==='junqi'&&r.match.id===future.match.id)!.reason,'选手在其他对局占桌');
 state=fixture(8);state.schedule!.running=false;state.event!.restMinutes=3;for(const a of state.schedule!.assignments.filter(a=>a.sport==='gomoku'))state.tournaments.gomoku=setResult(state.tournaments.gomoku,a.match,{kind:'played',games:['A','A'],first:'A',reason:'',referee:'test',updatedAt:new Date(2000).toISOString()});
 state=allocate(state,settings,2000);const resting=candidates(state,settings,2001).filter(r=>r.sport==='gomoku'&&r.match.ready);assert.ok(resting.length);assert.ok(resting.every(r=>r.reason==='选手休息中'));assert.ok(resting.every(r=>r.restUntil===182000));assert.ok(candidates(state,settings,182001).filter(r=>r.sport==='gomoku'&&r.match.ready).every(r=>!r.reason));
});

test('重复保存相同赛果不重播，A改B再改A产生新的有效播报记录',()=>{
 const actor={id:'admin',name:'管理员',role:'superadmin' as const};let s=fixture(8);s.schedule!.running=false;const id=buildBracket(s.tournaments.gomoku).flat().find(m=>m.ready)!.id;
 function save(games:('A'|'B')[],time:number){s=submitScore(s,actor,{sport:'gomoku',match:id,signature:matchSignature(s,'gomoku',id),result:{kind:'played',games,first:'A',reason:'核对',referee:'',updatedAt:''}},time);return audioJobs(s).find(j=>j.kind==='result'&&j.match===id)!.key;}
 const a=save(['A','A'],10000);assert.equal(save(['A','A'],11000),a);assert.notEqual(save(['B','B'],12000),a);assert.notEqual(save(['A','A'],13000),a);
});
test('数据库暂时断连返回503并允许同一令牌恢复，不把有效登录误判成401',async()=>{
 const db=await testDatabase();let failing=false;const wrapper={...db,query:(sql:string,args?:any[])=>{if(failing&&sql.startsWith('select id,name,role'))throw new Error('temporary database outage');return db.query(sql,args);}};
 const {app}=await buildServer(wrapper,'outage-test-secret-'.repeat(3));try{await db.query("insert into ops_accounts(id,email,name,role,password_hash) values('admin','outage@example.test','管理员','superadmin',$1)",[await hash('admin-password',4)]);const login=await app.inject({method:'POST',url:'/api/login',payload:{email:'outage@example.test',password:'admin-password'}});assert.equal(login.statusCode,200);const headers={authorization:'Bearer '+login.json().token};failing=true;assert.equal((await app.inject({url:'/api/me',headers})).statusCode,503);failing=false;assert.equal((await app.inject({url:'/api/me',headers})).statusCode,200);}finally{await app.close();await db.close();}
});

test('开赛不截断正在播放的有效叫号；失效片段释放通道和间隔完成前其他设备不能抢播',async()=>{
 const db=await testDatabase(),store=new Store(db),audio=new AudioQueue(store),state=fixture(8);state.schedule!.running=false;await store.create('channel',state,'unused');
 try{const calls=(await db.query("select id from ops_audio where kind='call' order by id limit 3")).rows,owner=randomUUID(),actor={id:'admin',name:'管理员',role:'superadmin' as const};
  const first=await audio.claim('channel',owner,calls[0].id) as any;await store.mutate('channel',actor,randomUUID(),{type:'begin'},s=>{s.state.schedule!.assignments.find(a=>a.id===first.job.assignment)!.status='playing';return s;});assert.equal((await db.query('select status from ops_audio where id=$1',[first.id])).rows[0].status,'playing');await audio.action('channel',owner,first.id,first.token,'heartbeat');await audio.action('channel',owner,first.id,first.token,'complete');
  await db.query("update ops_channels set next_at=now()-interval '1 second'");const second=await audio.claim('channel',owner,calls[1].id) as any;await store.mutate('channel',actor,randomUUID(),{type:'cancel'},s=>{s.state.schedule!.assignments.find(a=>a.id===second.job.assignment)!.status='cancelled';return s;});
  const other=randomUUID();assert.equal((await audio.claim('channel',other,calls[2].id) as any).job,undefined);await audio.action('channel',owner,second.id,second.token,'fail');assert.ok((await audio.claim('channel',other,calls[2].id) as any).nextAt);await db.query("update ops_channels set next_at=now()-interval '1 second'");assert.ok((await audio.claim('channel',other,calls[2].id) as any).job);
 }finally{await db.close();}
});
