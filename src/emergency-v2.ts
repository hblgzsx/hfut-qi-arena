import {sha256} from '@noble/hashes/sha2.js';
import type {State} from './engine.ts';
import {buildBracket,validateState,SPORT_NAMES} from './engine.ts';
import {defaultEvent} from './event-settings.ts';
import {occupied,tableName} from './scheduling.ts';
import {candidates} from './runtime-v2.ts';
import type {RuntimeSettings} from './runtime-v2.ts';
import type {EventReport} from './event-reports.ts';
export interface EmergencyPackage{format:'qi-arena-v2';eventId:string;version:number;lastSyncedAt:string;exportedAt:string;state:State;settings:RuntimeSettings;offlineCommands:unknown[];checksum:string}
async function digest(value:unknown){const bytes=new TextEncoder().encode(JSON.stringify(value));const result=globalThis.crypto?.subtle?new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)):sha256(bytes);return Array.from(result,n=>n.toString(16).padStart(2,'0')).join('');}
export async function emergencyPackage(input:Omit<EmergencyPackage,'format'|'exportedAt'|'checksum'>):Promise<EmergencyPackage>{const {eventId,version,state,settings,lastSyncedAt,offlineCommands}=structuredClone(input);const data={format:'qi-arena-v2' as const,eventId,version,state,settings,lastSyncedAt,offlineCommands,exportedAt:new Date().toISOString()};return {...data,checksum:await digest(data)};}
export async function parseEmergency(raw:string):Promise<EmergencyPackage>{if(raw.length>12*1024*1024)throw new Error('备份文件过大');const p=JSON.parse(raw);if(p.format!=='qi-arena-v2'||!Number.isInteger(p.version)||!Array.isArray(p.offlineCommands)||!/^\d{4}-/.test(p.lastSyncedAt))throw new Error('备份格式不正确');const {checksum,...body}=p;if(await digest(body)!==checksum)throw new Error('备份校验不通过，文件可能损坏');validateState(p.state);return p;}
async function cacheDb(){return new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open('qi-arena-v2-emergency',1);request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
export async function cacheEmergency(key:string,p:EmergencyPackage){const db=await cacheDb();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('snapshots','readwrite');tx.objectStore('snapshots').put(p,key);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
export async function cachedEmergency(key:string):Promise<EmergencyPackage|undefined>{const db=await cacheDb();try{return await new Promise((resolve,reject)=>{const r=db.transaction('snapshots').objectStore('snapshots').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db.close();}}
export function emergencyReport(p:EmergencyPackage):EventReport{
 const state=p.state,sections:EventReport['sections']=[];
 const reasons=candidates(state,p.settings,Date.parse(p.exportedAt));
 for(const sport of ['gomoku','junqi'] as const){const t=state.tournaments[sport],name=(id:string|null)=>t.players.find(p=>p.id===id)?.name??'待晋级',student=(id:string|null)=>t.players.find(p=>p.id===id)?.studentId??'';
 sections.push({title:SPORT_NAMES[sport]+' · 已进行与待赛记录',columns:['轮次 / 场次','选手 A / B（学号）','状态 / 比分 / 胜者','棋盘','人工记录 / 签字'],widths:[.17,.30,.21,.10,.22],minRowHeight:48,rows:buildBracket(t).flat().map(m=>{const a=state.schedule?.assignments.filter(a=>a.sport===sport&&a.match===m.id&&a.status!=='cancelled').sort((a,b)=>b.calledAt-a.calledAt)[0],reason=reasons.find(r=>r.sport===sport&&r.match.id===m.id)?.reason;return [m.label+'\n'+m.id,'A '+name(m.a.id)+(m.a.id?'\n'+student(m.a.id):'')+'\nB '+name(m.b.id)+(m.b.id?'\n'+student(m.b.id):''),(m.bye?'轮空':m.resolved?'已结束':a?.status==='playing'?'进行中':a&&occupied(a)?'已叫号':reason||'候场')+(m.result?'\n'+(m.result.kind==='played'?m.score.join(':'):({forfeit:'单方弃权',double:'双方弃权',adjudicated:'管理员裁定'} as Record<string,string>)[m.result.kind])+(m.winner?'\n胜者 '+name(m.winner):''):''),a?SPORT_NAMES[sport]+'\n'+a.table+'号桌':'待安排',''];})});}

 return {title:'应急接管赛程与人工记分表',event:state.event??defaultEvent(),generatedAt:p.exportedAt,revision:String(p.version),draft:false,summary:'最后云端确认 '+new Date(p.lastSyncedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+'（北京时间）'+' · 离线操作 '+p.offlineCommands.length+' 条',sections,notes:['本表用于断网接管。先核对已确认成绩，再手写后续桌号、比分和裁判签字。','未确定双方的对局不可提前安排；保持原签位与轮空，不重新抽签。','网络恢复后对照版本和逐场操作记录核查，不直接覆盖已更新的云端赛事。','本文件用于人工记录；完整恢复需同时保留 JSON 备份。']};
}
