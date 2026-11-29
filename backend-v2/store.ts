import {createHash,randomUUID} from 'node:crypto';
import {buildBracket,validateState} from '../src/engine.ts';
import type {State} from '../src/engine.ts';
import {SPORTS,occupied} from '../src/scheduling.ts';
import {audioJobs,defaultRuntime} from '../src/runtime-v2.ts';
import type {RuntimeSettings,Actor} from '../src/runtime-v2.ts';
import type {Database,Queryable} from './database.ts';
export const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export interface Snapshot{state:State;settings:RuntimeSettings;version:number}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function baseOf(state:State){const s=structuredClone(state);s.revision='';for(const sp of SPORTS)s.tournaments[sp].results={};s.audit=[];if(s.schedule){s.schedule.assignments=[];s.schedule.calls=[];}return s;}
export class Store{
 constructor(public db:Database,public changed:(id:string,version:number)=>void=()=>{}){}
 async load(id:string,db?:Queryable):Promise<Snapshot>{
  if(!db)return this.db.transaction(async q=>{await q.query('set transaction isolation level repeatable read');return this.load(id,q);});
  const event=(await db.query('select base,settings,version from ops_events where id=$1',[id])).rows[0];if(!event)throw new Error('赛事不存在');
  const state:State=structuredClone(event.base);state.revision=String(event.version);
  const results=await db.query('select sport,match_id,body from ops_results where event_id=$1',[id]);for(const r of results.rows)state.tournaments[r.sport as 'gomoku'|'junqi'].results[r.match_id]=r.body;
  if(state.schedule){state.schedule.assignments=(await db.query('select body from ops_assignments where event_id=$1 order by id',[id])).rows.map(r=>r.body);state.schedule.calls=(await db.query('select body from ops_calls where event_id=$1 order by id',[id])).rows.map(r=>r.body);}
  state.audit=(await db.query('select body from ops_audit where event_id=$1 order by created_at desc,id desc limit 200',[id])).rows.map(r=>r.body);
  return {state,settings:event.settings,version:Number(event.version)};
 }
 async create(id:string,state:State,passwordHash:string,settings=defaultRuntime()){
  validateState(state);await this.db.transaction(async db=>{
  for(const row of state.schedule?.assignments??[])if((await db.query('select id from ops_assignments where id=$1',[row.id])).rows.length)throw new Error('备份占桌ID已存在，请使用独立数据库迁移或结束原赛事后人工核对');await db.query('insert into ops_events(id,base,settings,password_hash) values($1,$2,$3,$4)',[id,baseOf(state),settings,passwordHash]);await db.query('insert into ops_channels(event_id) values($1)',[id]);const empty=structuredClone(state);for(const sp of SPORTS)empty.tournaments[sp].results={};if(empty.schedule){empty.schedule.assignments=[];empty.schedule.calls=[];}empty.audit=[];await this.persist(db,id,empty,state);await this.syncAudio(db,id,state,settings,true);await db.query('insert into ops_backups(id,event_id,version,body) values($1,$2,1,$3)',[randomUUID(),id,{state,settings,version:1}]);});
 }
 async mutate(id:string,actor:Actor,requestId:string,input:unknown,fn:(s:Snapshot,db:Queryable)=>Snapshot|Promise<Snapshot>){
  const response=await this.db.transaction(async db=>{
   await db.query('select id from ops_events where id=$1 for update',[id]);
   const previous=(await db.query('select * from ops_commands where event_id=$1 and request_id=$2',[id,requestId])).rows[0];if(previous){if(previous.actor_id!==actor.id||previous.input_hash!==hash(input))throw new Error('请求编号已用于不同操作');return previous.response;}
   const before=await this.load(id,db),after=await fn(structuredClone(before),db);validateState(after.state);
   const version=before.version+1;after.state.revision=String(version);
   await this.persist(db,id,before.state,after.state,actor.id);
   if(!same(baseOf(before.state),baseOf(after.state)))await db.query('update ops_events set base=$2 where id=$1',[id,baseOf(after.state)]);
   await db.query('update ops_events set version=$2,settings=$3,updated_at=now() where id=$1',[id,version,after.settings]);
   await this.syncAudio(db,id,after.state,after.settings);
   if((before.settings.resultsEnabled&&!after.settings.resultsEnabled)||(before.settings.callsEnabled&&!after.settings.callsEnabled))await db.query("update ops_audio set status='failed',error='自动播放已关闭，等待人工选择',ended_at=now() where event_id=$1 and status='playing' and (($2=false and kind='result') or ($3=false and kind='call'))",[id,after.settings.resultsEnabled,after.settings.callsEnabled]);
   const out={version,requestId};await db.query('insert into ops_commands(event_id,request_id,actor_id,input_hash,response) values($1,$2,$3,$4,$5)',[id,requestId,actor.id,hash(input),out]);return out;
  });this.changed(id,response.version);return response;
 }
 private async persist(db:Queryable,id:string,before:State,after:State,actor='system'){
  for(const sp of SPORTS){const old=before.tournaments[sp].results,next=after.tournaments[sp].results;for(const key of Object.keys(old))if(!next[key])await db.query('delete from ops_results where event_id=$1 and sport=$2 and match_id=$3',[id,sp,key]);for(const [key,value] of Object.entries(next))if(!same(value,old[key]))await db.query('insert into ops_results(event_id,sport,match_id,body) values($1,$2,$3,$4) on conflict(event_id,sport,match_id) do update set body=excluded.body',[id,sp,key,value]);}
  const old=new Map((before.schedule?.assignments??[]).map(a=>[a.id,a]));const changed=(after.schedule?.assignments??[]).filter(a=>!same(old.get(a.id),a)),removed=[...old.keys()].filter(key=>!after.schedule?.assignments.some(a=>a.id===key));
  // Release old table/player constraints before inserting replacement assignments.
  for(const key of [...changed.map(a=>a.id),...removed])await db.query('delete from ops_occupants where assignment_id=$1',[key]);
  for(const key of removed)await db.query('delete from ops_assignments where id=$1',[key]);
  for(const a of [...changed].sort((a,b)=>Number(occupied(a))-Number(occupied(b)))){await db.query('insert into ops_assignments(id,event_id,sport,table_no,match_id,status,body) values($1,$2,$3,$4,$5,$6,$7) on conflict(id) do update set table_no=excluded.table_no,status=excluded.status,body=excluded.body',[a.id,id,a.sport,a.table,a.match,a.status,a]);if(occupied(a))for(const player of a.players){const student=after.tournaments[a.sport].players.find(p=>p.id===player)?.studentId||a.sport+':'+player;await db.query('insert into ops_occupants(event_id,student_id,assignment_id) values($1,$2,$3)',[id,student,a.id]);}}
  for(const c of after.schedule?.calls??[])if(!before.schedule?.calls.some(o=>o.id===c.id))await db.query('insert into ops_calls(id,event_id,body) values($1,$2,$3) on conflict do nothing',[c.id,id,c]);
  for(const a of after.audit)if(!before.audit.some(o=>o.id===a.id))await db.query('insert into ops_audit(id,event_id,actor_id,body) values($1,$2,$3,$4) on conflict do nothing',[a.id,id,actor,a]);
 }
 async syncAudio(db:Queryable,id:string,state:State,settings:RuntimeSettings,importing=false){
  const jobs=audioJobs(state),freshJobs=new Map(jobs.map(j=>[j.key,j])),valid=new Set(freshJobs.keys());const existing=await db.query("select id,body,status from ops_audio where event_id=$1 and status<>'expired'",[id]);
  for(const r of existing.rows){const fresh=freshJobs.get(r.body.sourceKey??r.id);if(fresh?.kind==='call'&&r.status!=='playing'&&r.body.text!==fresh.text){await db.query("update ops_audio set body=jsonb_set(body,'{text}',$2::jsonb) where id=$1",[r.id,JSON.stringify(fresh.text)]);r.body.text=fresh.text;}let finishingCall=false;if(r.status==='playing'&&r.body.kind==='call'){const a=state.schedule?.assignments.find(a=>a.id===r.body.assignment);if(a?.status==='playing'){const t=state.tournaments[a.sport],m=buildBracket(t).flat().find(m=>m.id===a.match);finishingCall=!!m?.ready&&!m.resolved&&a.players[0]===m.a.id&&a.players[1]===m.b.id&&r.body.sport===a.sport&&r.body.match===a.match;}}if(!valid.has(r.body.sourceKey??r.id)&&!finishingCall)await db.query("update ops_audio set status='expired',error='对局已变更、开赛或取消' where id=$1",[r.id]);}
  for(const j of jobs){await db.query('insert into ops_audio(id,event_id,kind,body,status) values($1,$2,$3,$4,$5) on conflict do nothing',[id+':'+j.key,id,j.kind,{...j,sourceKey:j.key,imported:importing},importing?'delivered':'pending']);}
 }
 async backup(id:string){const snapshot=await this.db.transaction(async db=>{await db.query('select id from ops_events where id=$1 for update',[id]);const s=await this.load(id,db);await db.query('insert into ops_backups(id,event_id,version,body) values($1,$2,$3,$4)',[randomUUID(),id,s.version,s]);return s;});return snapshot;}
 async tick(id:string){const actor:Actor={id:'scheduler',name:'服务器调度',role:'superadmin'};const {allocate}=await import('../src/runtime-v2.ts');const snap=await this.load(id);const next=allocate(snap.state,snap.settings);if(next!==snap.state)await this.mutate(id,actor,randomUUID(),{type:'tick'},s=>({...s,state:allocate(s.state,s.settings)}));}
}
