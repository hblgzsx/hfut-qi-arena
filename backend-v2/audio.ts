import {randomUUID} from 'node:crypto';
import type {Store} from './store.ts';
export class AudioQueue{
 constructor(private store:Store){}
 async claim(event:string,owner:string,manualId?:string){let changedVersion:number|undefined;const out=await this.store.db.transaction(async db=>{
  await db.query('select id from ops_events where id=$1 for update',[event]);
  await db.query('select event_id from ops_channels where event_id=$1 for update',[event]);const snap=await this.store.load(event,db);await this.store.syncAudio(db,event,snap.state,snap.settings);
  const lost=await db.query("update ops_audio set status='failed',error='设备失联，播放状态不确定，请人工核对后重播',ended_at=now() where event_id=$1 and status='playing' and lease_until<now() returning id",[event]);
  if(lost.rows.length){const row=(await db.query("update ops_events set settings=jsonb_set(jsonb_set(settings,'{resultsEnabled}','false'),'{callsEnabled}','false'),version=version+1,updated_at=now() where id=$1 returning version",[event])).rows[0];changedVersion=Number(row.version);snap.settings.resultsEnabled=false;snap.settings.callsEnabled=false;}
  const channel=(await db.query('select * from ops_channels where event_id=$1',[event])).rows[0];if(!channel)throw new Error('赛事不存在');
  const playing=(await db.query("select * from ops_audio where event_id=$1 and status='playing' order by created_at limit 1",[event])).rows[0];
  if(playing)return playing.owner===owner?{job:playing.body,id:playing.id,token:playing.token,repeats:playing.kind==='call'?snap.settings.repeatCalls:1}:{waiting:'其他设备正在播放'};
  if(channel.owner&&new Date(channel.lease_until).getTime()>Date.now())return {waiting:'上一条播报正在停止，请等待通道释放'};
  if(new Date(channel.next_at).getTime()>Date.now())return {waiting:'播报间隔',nextAt:channel.next_at};
  let row;if(manualId){row=(await db.query("select * from ops_audio where event_id=$1 and id=$2 and status<>'expired'",[event,manualId])).rows[0];if(!row)throw new Error('此记录已失效');
   const clone=event+':manual:'+randomUUID();await db.query('insert into ops_audio(id,event_id,kind,body) values($1,$2,$3,$4)',[clone,event,row.kind,row.body]);row={...row,id:clone};
  }else{row=(await db.query("select * from ops_audio where event_id=$1 and status='pending' and (($2=true and kind='result' and (body->>'createdAt')::bigint>$4) or ($3=true and kind='call')) order by case when kind='result' then 0 else 1 end,created_at,id limit 1 for update",[event,snap.settings.resultsEnabled,snap.settings.callsEnabled,snap.settings.autoResultAfter??Date.now()])).rows[0];}
  if(!row)return {waiting:'没有待播记录'};const token=randomUUID();await db.query("update ops_audio set status='playing',owner=$2,token=$3,lease_until=now()+interval '30 seconds',started_at=now(),error=null where id=$1",[row.id,owner,token]);await db.query("update ops_channels set owner=$2,token=$3,lease_until=now()+interval '30 seconds' where event_id=$1",[event,owner,token]);return {id:row.id,job:row.body,token,repeats:row.kind==='call'?snap.settings.repeatCalls:1};
 });if(changedVersion)this.store.changed(event,changedVersion);return out;}
 async action(event:string,owner:string,id:string,token:string,action:'heartbeat'|'complete'|'fail',error=''){let changedVersion:number|undefined;const out=await this.store.db.transaction(async db=>{
  await db.query('select id from ops_events where id=$1 for update',[event]);
  await db.query('select event_id from ops_channels where event_id=$1 for update',[event]);const row=(await db.query('select * from ops_audio where event_id=$1 and id=$2 for update',[event,id])).rows[0];
  if(row?.status==='delivered'&&row.token===token&&row.owner===owner&&action==='complete')return {ok:true};
  if(row&&['expired','failed'].includes(row.status)&&row.owner===owner&&row.token===token&&action==='fail'){const settings=(await this.store.load(event,db)).settings,gap=row.kind==='call'?settings.callGapSeconds:settings.resultGapSeconds;await db.query("update ops_channels set next_at=greatest(next_at,now()+($4*interval '1 second')),owner=null,token=null,lease_until=null where event_id=$1 and owner=$2 and token=$3",[event,owner,token,gap]);return {ok:true};}
  if(!row||row.status!=='playing'||row.owner!==owner||row.token!==token||new Date(row.lease_until).getTime()<=Date.now())throw new Error('播报租约失效，停止本次播放并核对记录');
  const snap=await this.store.load(event,db);await this.store.syncAudio(db,event,snap.state,snap.settings);const valid=(await db.query('select status from ops_audio where id=$1',[id])).rows[0];if(valid.status!=='playing')throw new Error('对局已开赛或内容已更正，停止旧播报');
  if(action==='heartbeat'){await db.query("update ops_audio set lease_until=now()+interval '30 seconds' where id=$1",[id]);await db.query("update ops_channels set lease_until=now()+interval '30 seconds' where event_id=$1 and owner=$2 and token=$3",[event,owner,token]);return {ok:true};}
  await db.query('update ops_audio set status=$2,ended_at=now(),error=$3 where id=$1',[id,action==='complete'?'delivered':'failed',error.slice(0,200)]);
  // Manual replay acknowledges the source only after the entire clip/repeat sequence ends.
  if(action==='complete')await db.query("update ops_audio set status='delivered',ended_at=now() where event_id=$1 and body->>'sourceKey'=$2 and status in ('pending','failed')",[event,row.body.sourceKey]);
  const gap=row.kind==='call'?snap.settings.callGapSeconds:snap.settings.resultGapSeconds;
  await db.query("update ops_channels set next_at=now()+($2 * interval '1 second'),owner=null,token=null,lease_until=null where event_id=$1",[event,gap]);
  if(action==='fail'){const row=(await db.query("update ops_events set settings=jsonb_set(jsonb_set(settings,'{resultsEnabled}','false'),'{callsEnabled}','false'),version=version+1,updated_at=now() where id=$1 returning version",[event])).rows[0];changedVersion=Number(row.version);}return {ok:true};
 });if(changedVersion)this.store.changed(event,changedVersion);return out;}
}
