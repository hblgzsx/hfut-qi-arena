import {buildBracket,setResult,validateState} from './engine.ts';
import type {State,Sport,Result,Match} from './engine.ts';
import {SPORTS,occupied,tableKey,tableCallText,validateTableBindings,assertSafeCorrection} from './scheduling.ts';
import {matchSignature,redactState,resultAudit} from './cloud-policy.ts';
import {restMinutes} from './event-settings.ts';
import {announcementText,nextRoundLabel} from './announcement-text.ts';
export interface RuntimeSettings {heldTables:string[];heldMatches:string[];resultsEnabled:boolean;callsEnabled:boolean;callGapSeconds:number;resultGapSeconds:number;repeatCalls:number;autoResultAfter?:number}
export const defaultRuntime=():RuntimeSettings=>({heldTables:[],heldMatches:[],resultsEnabled:false,callsEnabled:false,callGapSeconds:15,resultGapSeconds:15,repeatCalls:2});
export type Actor={id:string;name:string;role:'superadmin'|'admin'|'referee'};
export type Candidate={sport:Sport;match:Match;position:number;reason:string;restUntil:number;played:number};
const person=(s:State,sp:Sport,id:string)=>s.tournaments[sp].players.find(p=>p.id===id)?.studentId||sp+':'+id;
export function candidates(state:State,settings:RuntimeSettings,now=Date.now()):Candidate[]{
 const active=new Set<string>(),rested=new Map<string,number>(),played=new Map<string,number>();
 for(const a of state.schedule?.assignments??[])for(const id of a.players){const key=person(state,a.sport,id);if(occupied(a))active.add(key);if(a.status==='finished')rested.set(key,Math.max(rested.get(key)??0,(a.finishedAt??a.calledAt)+restMinutes(state.event)*60000));}
 for(const sp of SPORTS)for(const m of buildBracket(state.tournaments[sp]).flat())if(m.ready&&m.resolved)for(const id of [m.a.id!,m.b.id!]){const key=person(state,sp,id);played.set(key,(played.get(key)??0)+1);}
 const rows:Candidate[]=[];
 for(const sport of SPORTS){const t=state.tournaments[sport],s=state.schedule;if(!s||s.draws[sport]!==t.drawnAt)continue;for(const match of buildBracket(t).flat()){
  if(match.resolved)continue;const keys=[match.a.id,match.b.id].filter((v):v is string=>!!v).map(id=>person(state,sport,id)),restUntil=Math.max(0,...keys.map(k=>rested.get(k)??0));
  const reason=!match.ready?'等待上游晋级':s.assignments.some(a=>a.sport===sport&&a.match===match.id&&occupied(a))?'已分配棋盘':settings.heldMatches.includes(sport+':'+match.id)?'管理员暂停此场':keys.some(k=>active.has(k))?'选手在其他对局占桌':restUntil>now?'选手休息中':'';
  rows.push({sport,match,position:s.queues[sport].indexOf(match.id),reason,restUntil,played:Math.max(0,...keys.map(k=>played.get(k)??0))});
 }}
 return rows.sort((a,b)=>a.played-b.played||a.match.round-b.match.round||(a.position<0?9999:a.position)-(b.position<0?9999:b.position)||a.sport.localeCompare(b.sport)||a.match.id.localeCompare(b.match.id));
}
export function allocate(state:State,settings:RuntimeSettings,now=Date.now()):State{
 let next=structuredClone(state);const schedule=next.schedule;if(!schedule)return state;
 const matches=new Map(SPORTS.flatMap(sp=>buildBracket(next.tournaments[sp]).flat().map(m=>[sp+':'+m.id,m] as const)));
 for(const a of schedule.assignments){const m=matches.get(a.sport+':'+a.match);if(occupied(a)&&(!m||m.a.id!==a.players[0]||m.b.id!==a.players[1]))throw new Error('占桌双方与签位不符，禁止自动覆盖');if(occupied(a)&&m?.resolved){a.status='finished';a.finishedAt=now;}}
 if(schedule.running){
  for(let guard=0;guard<60;guard++){
   const row=candidates(next,settings,now).find(row=>!row.reason&&Array.from({length:schedule.counts[row.sport]},(_,i)=>i+1).some(table=>tableAvailable(next,settings,row.sport,table)));
   if(!row)break;const table=Array.from({length:schedule.counts[row.sport]},(_,i)=>i+1).find(table=>tableAvailable(next,settings,row.sport,table))!;assign(next,row.sport,row.match,table,now);
  }
 }
 return JSON.stringify(state.schedule)===JSON.stringify(schedule)?state:next;
}
function tableAvailable(state:State,settings:RuntimeSettings,sport:Sport,table:number){const s=state.schedule!,key=tableKey(sport,table);return !settings.heldTables.includes(key)&&Object.values(s.bindings).some(keys=>keys.length===1&&keys[0]===key)&&!s.assignments.some(a=>a.sport===sport&&a.table===table&&occupied(a));}
function assign(state:State,sport:Sport,match:Match,table:number,now:number){const s=state.schedule!,id=crypto.randomUUID();s.assignments.push({id,sport,match:match.id,table,players:[match.a.id!,match.b.id!],status:'called',calledAt:now});s.calls.push({id:crypto.randomUUID(),assignment:id,text:tableCallText(state.tournaments[sport],table,match),createdAt:now});}
export function manualAssign(state:State,settings:RuntimeSettings,sport:Sport,matchId:string,table:number,now=Date.now()):State{
 const next=structuredClone(state),s=next.schedule;if(!s||!SPORTS.includes(sport)||!Number.isInteger(table)||table<1||table>s.counts[sport])throw new Error('棋盘不存在');
 const existing=s.assignments.find(a=>a.sport===sport&&a.match===matchId&&occupied(a));
 if(existing?.status==='playing'||next.tournaments[sport].results[matchId])throw new Error('已开赛或有比分，不能换桌');
 if(existing?.table===table)return state;if(existing)existing.status='cancelled';
 const row=candidates(next,settings,now).find(r=>r.sport===sport&&r.match.id===matchId);if(!row||row.reason)throw new Error(row?.reason||'对局不存在或已结束');
 if(!tableAvailable(next,settings,sport,table))throw new Error('目标棋盘占用、暂停或缺少裁判');
 assign(next,sport,row.match,table,now);return next;
}
export function submitScore(state:State,actor:Actor,input:{sport:Sport;match:string;signature:string;result:Result|null},now=Date.now()):State{
 const {sport,match,result}=input;if(!SPORTS.includes(sport)||matchSignature(state,sport,match)!==input.signature)throw new Error('此场双方、赛制或比分已变化，请重新核对');
 const m=buildBracket(state.tournaments[sport]).flat().find(m=>m.id===match);if(!m?.ready)throw new Error('双方未确定');
 if(actor.role==='referee'){
  const a=state.schedule?.assignments.find(a=>a.sport===sport&&a.match===match&&occupied(a));
  if(!a||!state.schedule?.bindings[actor.id]?.includes(tableKey(sport,a.table)))throw new Error('裁判只能录入自己负责棋盘的对局');
  if(a.status!=='playing'||m.resolved||!result||result.kind==='adjudicated')throw new Error('请先确认开赛，已结束对局的修改由管理员处理');
 }
 assertSafeCorrection(state,sport,match);const next=structuredClone(state),r=result?{...result,referee:actor.role!=='referee'?(state.tournaments[sport].results[match]?.referee||actor.name):actor.name,updatedAt:new Date(now).toISOString()}:null;
 next.tournaments[sport]=setResult(next.tournaments[sport],match,r);const after=buildBracket(next.tournaments[sport]).flat().find(v=>v.id===match)!;if(r&&m.result&&JSON.stringify([m.resolved,m.result.kind,m.winner,m.score])===JSON.stringify([after.resolved,r.kind,after.winner,after.score]))next.tournaments[sport].results[match].updatedAt=m.result.updatedAt;next.audit=[{id:crypto.randomUUID(),time:new Date(now).toISOString(),sport,message:resultAudit(state,sport,match,r,actor.name)},...next.audit].slice(0,200);return validateState(next);
}
export type AudioJob={key:string;kind:'call'|'result';text:string;sport:Sport;match:string;assignment?:string;revision:string;createdAt:number};
export function audioJobs(state:State):AudioJob[]{const rows:AudioJob[]=[];
 for(const c of state.schedule?.calls??[]){const a=state.schedule!.assignments.find(a=>a.id===c.assignment),m=a&&buildBracket(state.tournaments[a.sport]).flat().find(m=>m.id===a.match);if(a?.status==='called'&&m?.ready&&!m.resolved&&a.players[0]===m.a.id&&a.players[1]===m.b.id)rows.push({key:'call:'+c.id,kind:'call',text:tableCallText(state.tournaments[a.sport],a.table,m),sport:a.sport,match:a.match,assignment:a.id,revision:state.revision,createdAt:c.createdAt});}
 for(const sport of SPORTS){const t=state.tournaments[sport],rounds=buildBracket(t);for(const m of rounds.flat())if(m.ready&&m.resolved&&m.result&&m.bestOf===3){const name=(id:string|null)=>t.players.find(p=>p.id===id)?.name??'';rows.push({key:'result:'+JSON.stringify([sport,t.drawnAt,m.id,m.a.id,m.b.id,m.result.kind,m.winner,m.score,m.result.updatedAt]),kind:'result',text:announcementText({sport,match:m,name:name(m.winner),opponent:name(m.winner===m.a.id?m.b.id:m.a.id),champion:m.id!=='BRONZE'&&m.round===rounds.length-1,nextRound:m.id==='BRONZE'?'':nextRoundLabel(m.round,rounds.length)}),sport,match:m.id,revision:state.revision,createdAt:Date.parse(m.result.updatedAt)});}}
 return rows.sort((a,b)=>a.createdAt-b.createdAt||a.key.localeCompare(b.key));
}
export function publicSnapshot(state:State){return redactState(state,'public');}
export function assertReadyToStart(state:State){if(!state.schedule)throw new Error('请先配置棋盘与裁判');validateTableBindings(state.schedule);if(!SPORTS.some(sp=>state.tournaments[sp].seeds.length))throw new Error('请先锁定抽签');}
