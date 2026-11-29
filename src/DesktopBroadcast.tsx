import {useState} from 'react';
import {Mic2,Play,Square} from 'lucide-react';
import {DataTable} from './DataTable';
import type {RuntimeSettings} from './runtime-v2';

type AudioRow={id:string;kind:'call'|'result';status:string;started_at?:string;error?:string;body:{text:string;createdAt:number;imported?:boolean}};
const audioStatus:Record<string,string>={pending:'待播',playing:'正在播',delivered:'已播完',failed:'待人工核对',expired:'已失效'};

export function DesktopBroadcast({rows,settings,speaker,offline,message,onSpeaker,onSettings,onPlay,onStop,onStopAutomatic}:{rows:AudioRow[];settings:RuntimeSettings;speaker:boolean;offline:boolean;message:string;onSpeaker:(enabled:boolean)=>void;onSettings:(change:RuntimeSettings)=>void;onPlay:(id:string)=>void;onStop:()=>void;onStopAutomatic:()=>void}){
 const [filter,setFilter]=useState<'all'|'call'|'result'>('all');
 const [query,setQuery]=useState('');
 const visible=rows.filter(row=>(filter==='all'||row.kind===filter)&&row.body.text.includes(query.trim()));
 const status=(row:AudioRow)=>{
  if(row.status==='pending'&&row.kind==='result'&&row.body.createdAt<=(settings.autoResultAfter??Date.now()))return '仅可手动';
  if(row.status==='delivered'&&row.body.imported&&!row.started_at)return '导入归档';
  return audioStatus[row.status]??row.status;
 };
 return <>
 <section className="panel desktop-panel">
  <div className="section-title"><div><h2><Mic2 size={18}/> 自动播报设置</h2><p>先播成绩，按设定间隔后再叫号。</p></div><div className="toolbar-actions"><button className="button secondary small" disabled={offline} onClick={onStopAutomatic}>停止自动，保留记录供手动选择</button><button className="button secondary small" onClick={onStop}><Square size={14}/>停止当前播放</button></div></div>
  <div className="desktop-audio-top">
   <label className="desktop-audio-tile"><input type="checkbox" checked={speaker} disabled={offline} onChange={e=>onSpeaker(e.target.checked)}/><span><b>本机负责播放</b><small>在连接音响的主机上开启。</small></span></label>
   <label className="desktop-audio-tile"><input type="checkbox" aria-label="自动成绩播报 · 仅三局两胜" checked={settings.resultsEnabled} disabled={offline} onChange={e=>onSettings({...settings,resultsEnabled:e.target.checked})}/><span><b>成绩自动播报</b><small>仅播本次开启后确认的三局两胜赛果。</small></span></label>
   <label className="desktop-audio-tile"><input type="checkbox" checked={settings.callsEnabled} disabled={offline} onChange={e=>onSettings({...settings,callsEnabled:e.target.checked})}/><span><b>自动叫号</b><small>朗读双方姓名、棋类和桌号。</small></span></label>
  </div>
  {message&&<p className="desktop-notice" role="status">{message}</p>}
  <div className="desktop-audio-params">{(['callGapSeconds','resultGapSeconds','repeatCalls'] as const).map(k=><label key={k}>{{callGapSeconds:'叫号完成后间隔（秒）',resultGapSeconds:'成绩完成后间隔（秒）',repeatCalls:'每条叫号朗读遍数'}[k]}<input type="number" disabled={offline} min={k==='callGapSeconds'?5:k==='repeatCalls'?1:0} max={k==='repeatCalls'?3:300} defaultValue={settings[k]} key={settings[k]} onBlur={e=>{const n=Number(e.target.value);if(e.target.value&&n!==settings[k])onSettings({...settings,[k]:n});}}/></label>)}</div>
 </section>
 <section className="panel desktop-panel">
  <div className="section-title"><div><h2>播报记录</h2><p>可单独选择有效记录手动播放。</p></div><div className="toolbar-actions"><input aria-label="搜索播报内容" placeholder="搜索姓名、桌号" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="筛选播报类型" value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">全部记录</option><option value="call">叫号记录</option><option value="result">成绩记录</option></select></div></div>
  <DataTable label="播报任务" rows={visible} rowKey={row=>row.id} columns={[{title:'类型',cell:row=>row.kind==='call'?'叫号':'成绩'},{title:'内容',cell:row=>row.body.text},{title:'状态',cell:row=>status(row)},{title:'操作',cell:row=><button className="button secondary small" disabled={offline||row.status==='expired'} onClick={()=>onPlay(row.id)}><Play size={14}/>手动播放此条</button>}]}/>
 </section>
 </>;
}
