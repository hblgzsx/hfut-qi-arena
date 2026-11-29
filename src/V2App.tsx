import './local-browser';
import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {buildBracket,emptyState,emptyTournament,SPORT_NAMES,validateState} from './engine';
import type {State,Sport} from './engine';
import {defaultEvent} from './event-settings';
import {emptySchedule,tableKey,occupied,tableName} from './scheduling';
import {allocate,candidates,defaultRuntime,manualAssign,submitScore} from './runtime-v2';
import type {Actor,RuntimeSettings} from './runtime-v2';
import {matchSignature} from './cloud-policy';
import {cachedEmergency,cacheEmergency,emergencyPackage,parseEmergency,emergencyReport} from './emergency-v2';
import type {EmergencyPackage} from './emergency-v2';
import {RefereeExport} from './RefereeExport';
import {ReportActions} from './ReportActions';
import {eventReport} from './event-reports';
import {prizeReceipt} from './prize-receipt';
import {DataTable} from './DataTable';
import {readRegistration,download} from './excel';
import './style.css';
import './refinements.css';
import './arena.css';
import './competition.css';
import './theme-light.css';
import './theme.css';
import './experience.css';
import './floor.css';
import './workspace.css';
import './referee-management.css';
import './data-tables.css';
import './draw-studio.css';
import './table-match.css';
import './broadcast-console.css';
import './desktop-ui.css';
import {ArrowUpRight,ChevronRight,ClipboardList,History,Menu,Monitor,Plus,Radio,Settings2,ShieldCheck,Users,Wifi} from 'lucide-react';
import {Arena,FitBracket,recoverAnnouncements,ResultBroadcast} from './Arena';
import type {Announcement} from './Arena';
import {ScoreForm,PrizeCard,Rules} from './EventViews';
import {RulesEditor} from './RulesEditor';
import {DrawStudio} from './DrawStudio';
import {BackdropPanel} from './BackdropPanel';
import type {ImportPreview} from './excel';
import {EventClock} from './EventClock';
import {ThemeToggle} from './ThemeToggle';
import {DesktopBroadcast} from './DesktopBroadcast';
import {ArenaBrand,DesktopLobby,DesktopOverview,SportTabs,eventNavigation} from './DesktopEventViews';
import {standings,tournamentRules} from './engine';
import {eventTime} from './event-settings';
type Snap={state:State;settings:RuntimeSettings;version:number};
const initialToken=sessionStorage.getItem('qi-v2-token')??'';
function App(){
 const modalRef=useRef<HTMLElement>(null);
 const [setupRequired,setSetupRequired]=useState(false),[setupName,setSetupName]=useState('超级管理员'),[setupConfirm,setSetupConfirm]=useState(''),[hostInfo,setHostInfo]=useState<any>(null);
 const [token,setToken]=useState(initialToken),[actor,setActor]=useState<Actor|null>(()=>{try{return initialToken?JSON.parse(sessionStorage.getItem('qi-v2-actor')??'null'):null;}catch{return null;}}),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[events,setEvents]=useState<any[]>([]),[id,setId]=useState(''),[snap,setSnap]=useState<Snap|null>(null),[tab,setTab]=useState('总览'),[targetTable,setTargetTable]=useState(1),[sport,setSport]=useState<Sport>('gomoku'),[message,setMessage]=useState(''),[connected,setConnected]=useState(false),[lastSync,setLastSync]=useState(''),[busy,setBusy]=useState(false),[offline,setOffline]=useState(false),[journal,setJournal]=useState<any[]>([]),[members,setMembers]=useState<any[]>([]),[audio,setAudio]=useState<any[]>([]),[grant,setGrant]=useState(''),[eventPassword,setEventPassword]=useState(''),[editor,setEditor]=useState<any>(null),[backup,setBackup]=useState<EmergencyPackage|null>(null);
 const [backupHistory,setBackupHistory]=useState<any[]>([]);
 const creationPassword=useRef('');
 const [screenMode,setScreenMode]=useState(false),[projection,setProjection]=useState(false),[mobileNav,setMobileNav]=useState(false);
 const [drawView,setDrawView]=useState<Sport|null>(null),[backdrop,setBackdrop]=useState(false),[graph,setGraph]=useState(true);
 const [playerQuery,setPlayerQuery]=useState(''),[announcement,setAnnouncement]=useState<Announcement|null>(null),[audioStatus,setAudioStatus]=useState('');

 const [credentials,setCredentials]=useState<Record<string,string>>({}),[accountQuery,setAccountQuery]=useState('');
 useEffect(()=>{
  if(!editor)return;
  const previous=document.activeElement as HTMLElement|null;
  const overflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  modalRef.current?.focus();
  function keydown(e:KeyboardEvent){
   if(e.key==='Escape'&&!busy){e.preventDefault();setEditor(null);}
   if(e.key==='Tab'&&modalRef.current){
    const fields=Array.from(modalRef.current.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled):not([type=hidden]),select:not(:disabled),textarea:not(:disabled),a[href],summary')).filter(el=>el.getClientRects().length);
    const first=fields[0],last=fields.at(-1);
    if(e.shiftKey&&(document.activeElement===first||document.activeElement===modalRef.current)){e.preventDefault();last?.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
   }
  }
  document.addEventListener('keydown',keydown);
  return ()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',keydown);previous?.focus();};
 },[editor?.type,busy]);
 const pending=useRef<{event:string;payload:any}|null>(null),reading=useRef(false),readAgain=useRef(false),refreshLatest=useRef<()=>void>(()=>{}),offlineRef=useRef(offline);offlineRef.current=offline;
 const model=useRef(snap);model.current=snap;const currentEvent=useRef(id);currentEvent.current=id;const manualAudio=useRef<AbortController|null>(null),owner=useRef(crypto.randomUUID()),offlineBase=useRef<number|null>(null),lastExport=useRef(0),settingsRef=useRef<RuntimeSettings>(defaultRuntime());if(snap)settingsRef.current=snap.settings;
 async function api(path:string,body?:unknown,signal?:AbortSignal){const own=new AbortController(),abort=()=>own.abort();signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,12000);try{const r=await fetch('/api'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),'X-Event-Grant':grant},body:body===undefined?undefined:JSON.stringify(body),signal:own.signal});const data=await r.json();if(!r.ok)throw Object.assign(new Error(data.error??'请求失败'),{status:r.status});return data;}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}}
 async function run(fn:()=>Promise<void>){setBusy(true);try{await fn();}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 useEffect(()=>{void api('/setup').then(v=>setSetupRequired(v.required)).catch(()=>{});},[]);
 useEffect(()=>{if(!actor||actor.role==='referee')return;void api('/host-info').then(setHostInfo).catch(()=>{});},[actor?.id]);
 useEffect(()=>{if(!token)return;void api('/me').then(async data=>{setActor(data.actor);sessionStorage.setItem('qi-v2-actor',JSON.stringify(data.actor));setEvents(await api('/events'));if(data.actor.role!=='referee')setMembers(await api('/accounts'));}).catch(e=>{setMessage(e.message);if(e.status===401){setToken('');setActor(null);sessionStorage.removeItem('qi-v2-token');sessionStorage.removeItem('qi-v2-actor');}});},[token]);
 refreshLatest.current=()=>void refresh();
 async function refresh(){if(!id||offline)return;if(reading.current){readAgain.current=true;return;}reading.current=true;try{const next:Snap=await api('/events/'+id);if(currentEvent.current!==id||offlineRef.current||(model.current&&model.current.version>next.version))return;setSnap(next);setConnected(true);const at=new Date().toISOString();setLastSync(at);if(actor?.role!=='referee'){const pkg=await emergencyPackage({eventId:id,version:next.version,state:next.state,settings:next.settings,lastSyncedAt:at,offlineCommands:[]});await cacheEmergency(actor!.id+':'+id,pkg);setBackup(pkg);void import('./event-report-pdf');const config=next.state.event?.autoBackup;if(config?.enabled&&Date.now()-lastExport.current>=config.intervalMinutes*60000){lastExport.current=Date.now();download('赛事自动备份-'+id+'-'+next.version+'.json',new Blob([JSON.stringify(pkg)],{type:'application/json'}));}}}catch(e){setConnected(false);setMessage((e as Error).message+'；本地已确认快照仍保留。');}finally{reading.current=false;if(readAgain.current){readAgain.current=false;queueMicrotask(()=>refreshLatest.current());}}}
 useEffect(()=>{if(!id||!actor||offline||(actor.role==='referee'&&!grant))return;void refresh();const timer=setInterval(()=>void refresh(),15000);const control=new AbortController();void(async()=>{try{const r=await fetch('/api/events/'+id+'/stream',{headers:{Authorization:'Bearer '+token,'X-Event-Grant':grant},signal:control.signal});if(!r.ok)return;const reader=r.body!.getReader(),decoder=new TextDecoder();while(!control.signal.aborted){const {value,done}=await reader.read();if(done)break;if(decoder.decode(value).includes('data:'))void refresh();}}catch{/* Periodic read reconnects without any writes. */}})();return()=>{clearInterval(timer);control.abort();manualAudio.current?.abort();};},[id,actor?.id,grant,offline]);
 async function command(c:any){if(!snap||!actor)return;if(offline){let state=snap.state,settings=snap.settings;if(c.type==='assign')state=manualAssign(state,settings,c.sport,c.match,c.table);else if(c.type==='score')state=submitScore(state,actor,c);else if(c.type==='begin'){state=structuredClone(state);const a=state.schedule!.assignments.find(a=>a.id===c.assignment);if(!a||a.status!=='called')throw new Error('对局不是候场状态');a.status='playing';}else throw new Error('离线只允许安排、开赛和记分，请联网后修改其他设置');state=structuredClone(state);state.schedule!.running=false;const next={...snap,state:allocate(state,settings)};const list=[...journal,{time:new Date().toISOString(),command:c,baseVersion:offlineBase.current}];setJournal(list);setSnap(next);const pkg=await emergencyPackage({eventId:id,version:offlineBase.current??snap.version,state:next.state,settings,lastSyncedAt:lastSync,offlineCommands:list});await cacheEmergency(actor.id+':'+id,pkg);setBackup(pkg);void import('./event-report-pdf');setMessage('离线操作已保存到本机；尚未上传云端。');return;}
  if(actor.role!=='referee'&&!c.__verified){setEditor({type:'verify',command:c,password:'',reason:c.reason??'管理员现场确认'});return;}if(pending.current)throw new Error('上一条请求尚未确认，请先点击重试确认。');const {__verified,...value}=c;const requestId=crypto.randomUUID(),payload={requestId,command:{...value,password:c.password??eventPassword,reason:c.reason??'管理员现场确认'}};pending.current={event:id,payload};try{await api('/events/'+id+'/commands',payload);pending.current=null;await refresh();setEditor(null);if(c.type==='draw'){setDrawView(c.sport);setTab('对阵');}setMessage('操作已确认保存。');}catch(e){if((e as any).status&&((e as any).status<500))pending.current=null;throw new Error((e as Error).message+'。请求编号：'+requestId+'；网络结果不确定时，请用同一请求重试确认。');}}
 async function saveSettings(next:RuntimeSettings){await command({type:'settings',settings:{heldTables:next.heldTables,heldMatches:next.heldMatches,resultsEnabled:next.resultsEnabled,callsEnabled:next.callsEnabled,callGapSeconds:next.callGapSeconds,resultGapSeconds:next.resultGapSeconds,repeatCalls:next.repeatCalls}});}
 async function loadAudio(){if(id&&actor?.role!=='referee')setAudio(await api('/events/'+id+'/audio'));}
 useEffect(()=>{if(tab!=='播报'||offline||!id||actor?.role==='referee')return;void loadAudio().catch(e=>setMessage(e.message));const timer=setInterval(()=>void loadAudio().catch(()=>{}),5000);return()=>clearInterval(timer);},[tab,id,offline,actor?.role]);
 const speak=async(text:string,signal:AbortSignal)=>{if(!('speechSynthesis'in window))throw new Error('本机浏览器不支持语音');let voices=speechSynthesis.getVoices().filter(v=>/^zh/i.test(v.lang));if(!voices.length){await new Promise(r=>setTimeout(r,500));voices=speechSynthesis.getVoices().filter(v=>/^zh/i.test(v.lang));}const voice=voices.find(v=>v.localService)??voices[0];if(!voice)throw new Error('请安装中文语音或更换播报电脑');for(const part of text.match(/[^。！？；]+[。！？；]?/g)??[text])await new Promise<void>((resolve,reject)=>{const u=new SpeechSynthesisUtterance(part);u.voice=voice;u.lang=voice.lang;let settled=false;const finish=(error?:Error)=>{if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',abort);u.onend=null;u.onerror=null;if(error){speechSynthesis.cancel();reject(error);}else resolve();},abort=()=>finish(new Error('已停止，记录保留'));const timer=setTimeout(()=>finish(new Error('语音未完整结束，已暂停；请核对后手动重播')),45000);u.onend=()=>finish();u.onerror=()=>finish(new Error('语音失败，已暂停自动队列'));signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();else speechSynthesis.speak(u);});};
 async function play(manualId?:string){if(manualAudio.current||offline)return;const control=new AbortController();manualAudio.current=control;let job:any,renew:ReturnType<typeof setInterval>|undefined;try{job=await api('/events/'+id+'/audio/claim',{owner:owner.current,manualId},control.signal);if(!job.job){if(manualId)setMessage(job.waiting);return;}setMessage('正在播报：'+job.job.text);
  setAudioStatus(job.job.text);
  const latest=model.current?.state;
  if(latest&&job.job.kind==='result')setAnnouncement(recoverAnnouncements(latest).find(a=>a.sport===job.job.sport&&a.match.id===job.job.match)??null);let renewing=false;renew=setInterval(()=>{if(renewing)return;renewing=true;void api('/events/'+id+'/audio/action',{owner:owner.current,id:job.id,token:job.token,action:'heartbeat'},control.signal).catch(()=>control.abort()).finally(()=>{renewing=false;});},5000);for(let i=0;i<job.repeats;i++){if(i)await new Promise<void>((resolve,reject)=>{const abort=()=>{clearTimeout(timer);reject(new Error('已停止'));};const timer=setTimeout(()=>{control.signal.removeEventListener('abort',abort);resolve();},2000);control.signal.addEventListener('abort',abort,{once:true});});await speak(job.job.text,control.signal);}await api('/events/'+id+'/audio/action',{owner:owner.current,id:job.id,token:job.token,action:'complete'},control.signal);setMessage('此条已完整播完，等待服务器间隔。');}
 catch(e){setMessage((e as Error).message);if(job?.job)await api('/events/'+id+'/audio/action',{owner:owner.current,id:job.id,token:job.token,action:'fail',error:(e as Error).message}).catch(()=>{});await refresh();}finally{clearInterval(renew);manualAudio.current=null;setAudioStatus('');void loadAudio().catch(()=>{});}}
 const [speaker,setSpeaker]=useState(false);useEffect(()=>{if(!speaker||offline)return;const timer=setInterval(()=>{const s=settingsRef.current;if(s.resultsEnabled||s.callsEnabled)void play();},1500);return()=>{clearInterval(timer);manualAudio.current?.abort();};},[speaker,offline,id,token]);
 async function exportBackup(){if(!backup)throw new Error('尚未保存快照');download('应急完整备份-'+id+'-'+backup.version+'.json',new Blob([JSON.stringify(backup)],{type:'application/json'}));}
 async function emergency(){if(actor?.role==='referee')throw new Error('离线接管仅管理员可用');manualAudio.current?.abort();const pkg=backup??await cachedEmergency(actor!.id+':'+id);if(!pkg)throw new Error('本机没有确认快照，请导入备份');setSnap({state:{...pkg.state,schedule:pkg.state.schedule?{...pkg.state.schedule,running:false}:undefined},settings:pkg.settings,version:pkg.version});setLastSync(pkg.lastSyncedAt);offlineBase.current=pkg.version;setJournal(pkg.offlineCommands);setBackup(pkg);setOffline(true);setMessage('已进入离线应急接管。自动调度和播报关闭，操作仅存本机，请同时下载JSON和PDF。');}
 if(!actor)return <main className="desktop-login panel"><ArenaBrand/><ThemeToggle/><h1>{setupRequired?'首次启动 · 设置超级管理员':'赛事工作台'}</h1><form onSubmit={e=>{e.preventDefault();void run(async()=>{if(setupRequired)await api('/setup',{email,password,name:setupName,confirm:setupConfirm});const data=await api('/login',{email,password});setSetupRequired(false);setSetupConfirm('');sessionStorage.setItem('qi-v2-token',data.token);setToken(data.token);setActor(data.actor);sessionStorage.setItem('qi-v2-actor',JSON.stringify(data.actor));setPassword('');});}}>{setupRequired&&<label>管理员姓名<input required value={setupName} onChange={e=>setSetupName(e.target.value)}/></label>}<label>邮箱<input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>密码<input type="password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>{setupRequired&&<label>再次输入密码（至少12位）<input type='password' required minLength={12} value={setupConfirm} onChange={e=>setSetupConfirm(e.target.value)}/></label>}<button disabled={busy}>{setupRequired?'保存管理员并进入系统':'登录'}</button></form><p role="status">{message}</p><p>{setupRequired?'首次设置仅允许在主机本机完成；此后通过账号登录，无公开注册。':'仅限管理员创建的账号，无公开注册。'}</p></main>;
 const isAdmin=actor.role!=='referee';
 const state=snap?.state, s=state?.schedule;
 const event=state?.event??defaultEvent();
 const title=eventNavigation.find(n=>n.id===tab)?.label??({账号:'裁判与权限管理',播报:'播报控制台',记录:'操作记录', '资料与应急':'资料、打印与备份'}[tab]??'赛事中心');
 const name=(sp:Sport,p:string|null)=>state?.tournaments[sp].players.find(v=>v.id===p)?.name??'等待晋级';
 const connection=offline?'离线接管':connected?'已同步':id?'待连接':'现场工作台';
 function navigate(next:string){setTab(next);setScreenMode(false);setMobileNav(false);}
 function selectEvent(value:string){setId(value);setBackupHistory([]);setSnap(null);setGrant('');setBackup(null);setEventPassword('');setAudio([]);setAnnouncement(null);setMessage('');setConnected(false);setLastSync('');setProjection(false);navigate(isAdmin?'总览':'现场');}
 function exitScreen(next?:string){if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{});setProjection(false);if(next)navigate(next);}
 function openScore(sp:Sport,match:string){if(!state)return;const found=buildBracket(state.tournaments[sp]).flat().find(m=>m.id===match);if(!found?.ready)return;setMessage('');setEditor({type:'score',sport:sp,match,matchData:found,signature:matchSignature(state,sp,match)});}
 function exitLogin(){
  manualAudio.current?.abort();sessionStorage.removeItem('qi-v2-token');sessionStorage.removeItem('qi-v2-actor');
  setToken('');setActor(null);setCredentials({});creationPassword.current='';setMembers([]);setEvents([]);setHostInfo(null);setEditor(null);setSpeaker(false);setOffline(false);pending.current=null;selectEvent('');
 }
 const newEvent=()=>setEditor({type:'create'});
 const refreshEvents=()=>void run(async()=>{setEvents(await api('/events'));setMessage('赛事列表已更新');});
 const projected=projection&&state&&!backdrop;
 return <div className={`app desktop-app ${screenMode?'desktop-compact':''} ${offline?'desktop-offline':''}`}>
  {!projected&&!backdrop&&<>
  <aside className="sidebar desktop-sidebar" data-tools-open={mobileNav}>
   <ArenaBrand onHome={()=>{if(!offline)selectEvent('');}}/>
   <button className="mobile-tools" aria-expanded={mobileNav} onClick={()=>setMobileNav(v=>!v)}><Menu size={16}/>赛事菜单</button>
   <div className="desktop-sidebar-content">
    <label className="event-switch">当前竞赛<select aria-label="选择比赛" value={id} disabled={offline} onChange={e=>selectEvent(e.target.value)}><option value="">选择赛事</option>{events.map(e=><option key={e.id} value={e.id}>{e.event?.name??e.id}</option>)}</select></label>
    <nav aria-label="赛事导航">
    {!state&&<button className={tab!=='账号'?'active':''} onClick={()=>navigate(isAdmin?'总览':'现场')}><ClipboardList size={18}/>赛事中心</button>}
    {state&&eventNavigation.filter(n=>isAdmin||n.id==='现场').map(({id:idTab,label,icon:Icon})=><button key={idTab} className={tab===idTab?'active':''} aria-current={tab===idTab?'page':undefined} onClick={()=>navigate(idTab)}><Icon size={18}/>{!isAdmin?'我的棋盘':label}</button>)}
    </nav>
    {isAdmin&&<nav aria-label="管理工具">
     {state&&<><button className={tab==='播报'?'active':''} onClick={()=>navigate('播报')}><Radio size={17}/>播报控制台</button><button className={tab==='资料与应急'?'active':''} onClick={()=>navigate('资料与应急')}><Settings2 size={17}/>资料、打印与备份</button><button className={tab==='记录'?'active':''} onClick={()=>navigate('记录')}><History size={17}/>操作记录</button></>}
     {state&&<button disabled={offline} onClick={newEvent}><Plus size={17}/>添加竞赛</button>}
     <button className={tab==='账号'?'active':''} onClick={()=>navigate('账号')}><Users size={17}/>裁判管理</button>
     {state&&<button onClick={()=>setBackdrop(true)}><Monitor size={17}/>颁奖背景 / PPTX</button>}
    </nav>}
    {state&&isAdmin&&<div className="sidebar-event sidebar-university"><img src={`${import.meta.env.BASE_URL}brand/hfut-sidebar.svg`} alt="合肥工业大学校徽"/><strong>合肥工业大学</strong><span>{event.name}</span><div className="event-date">{eventTime(event)}</div></div>}
    </div>
  </aside>
  <div className="main-shell" data-sport={sport}>
   <header className="topbar"><div className="breadcrumb">{state?event.name:'弈境'}<ChevronRight size={14}/><b>{!isAdmin&&state?'我的棋盘':state||tab==='账号'?title:'赛事中心'}</b></div>
    <div className="topbar-right"><EventClock/><span className="local-badge"><i/>{connection}</span><span className="desktop-user"><ShieldCheck size={14}/>{actor.name}</span><ThemeToggle/><button className="button secondary small" onClick={exitLogin}>退出登录</button></div>
   </header>
   <main className="desktop-main">
   {(tab!=='播报'&&message||pending.current)&&<aside className="desktop-notice" role="status">{message}{pending.current&&<button className="button secondary small" onClick={()=>void run(async()=>{const p=pending.current!;await api('/events/'+p.event+'/commands',p.payload);pending.current=null;await refresh();setEditor(null);setMessage('原请求已确认，同一请求不会重复记分。');})}>重试确认上一条请求</button>}</aside>}
   {isAdmin&&hostInfo&&(!state||tab==='现场')&&<details className="desktop-host"><summary><Wifi size={16}/>现场连接地址 · 裁判扫码或输入网址</summary><div>{hostInfo.qr&&<img alt="裁判连接二维码" src={hostInfo.qr} width={128} height={128}/>}<div>{hostInfo.urls?.length?hostInfo.urls.map((url:string)=><p key={url}><a href={url} target="_blank" rel="noreferrer">{url}</a>{navigator.clipboard&&<button className="text-button" onClick={()=>void navigator.clipboard.writeText(url).then(()=>setMessage('已复制裁判连接网址。')).catch(()=>setMessage('请选中网址后复制。'))}>复制网址</button>}</p>):<p>连接现场局域网后刷新页面，即可查看访问地址。</p>}<small>备份文件夹 · {hostInfo.backupFolder}</small></div></div></details>}
   {!state&&tab!=='账号'&&(!isAdmin&&id?<form className="panel desktop-unlock" onSubmit={e=>{e.preventDefault();void run(async()=>{setGrant((await api('/events/'+id+'/unlock',{password:eventPassword})).grant);});}}><h1>{events.find(e=>e.id===id)?.event?.name??'进入赛事'}</h1><label>当前赛事密码<input type="password" required autoComplete="off" value={eventPassword} onChange={e=>setEventPassword(e.target.value)}/></label><button className="button primary" disabled={busy}>进入赛事</button></form>:id?<section className="panel desktop-empty" aria-busy="true"><h2>正在载入赛事</h2><button className="button secondary" onClick={()=>void refresh()}>重试连接</button></section>:<DesktopLobby events={events} isAdmin={isAdmin} onSelect={selectEvent} onCreate={newEvent} onRefresh={refreshEvents}/>)}
   {state&&isAdmin&&tab!=='账号'&&<div className="page-heading desktop-heading"><div><div className="eyebrow"><span className="orange-line"/>{title}</div><h1>{tab==='总览'?event.name:title}</h1>{tab==='总览'&&<p>{eventTime(event)} · {event.venue}</p>}</div><div className="heading-actions"><button className="button secondary" onClick={()=>setProjection(true)}><Monitor size={16}/>现场大屏<ArrowUpRight size={14}/></button><button className="button primary" onClick={()=>navigate(tab==='现场'?'候场':'现场')}>{tab==='现场'?<ClipboardList size={17}/>:<Monitor size={17}/>} {tab==='现场'?'查看候场':'现场调度'}</button></div></div>}
   {state&&isAdmin&&['总览','对阵','候场','选手','奖品','规则'].includes(tab)&&<SportTabs state={state} sport={sport} onChange={sp=>{setSport(sp);setTargetTable(1);setPlayerQuery('');}}/>}
   {state&&tab==='总览'&&isAdmin&&<DesktopOverview state={state} sport={sport} onTab={navigate} onScreen={()=>setProjection(true)} onScore={openScore} onDraw={()=>setDrawView(sport)} onImport={()=>setEditor({type:'import'})}/>}
 {tab==='账号'&&isAdmin&&<section className='panel desktop-panel'><h2>裁判账号与权限</h2><label>查找裁判姓名或邮箱<input value={accountQuery} onChange={e=>setAccountQuery(e.target.value)}/></label><RefereeExport rows={members.filter(m=>m.role==='referee').map(m=>({name:m.name,email:m.email,password:credentials[m.email],status:m.disabled?'已停用':'有效'}))}/><button onClick={()=>setEditor({type:'account',role:'referee'})}>添加裁判 / 管理员</button><DataTable label="裁判账号" rows={members.filter(m=>(m.name+' '+m.email).toLowerCase().includes(accountQuery.toLowerCase()))} rowKey={r=>r.id} columns={[{title:'姓名',cell:r=>r.name},{title:'邮箱',cell:r=>r.email},{title:'角色',cell:r=>r.role},{title:'状态',cell:r=>r.disabled?'已停用':'有效'},{title:'操作',cell:r=>r.role==='referee'&&!r.disabled?<><button onClick={()=>setEditor({type:'resetAccount',account:r})}>重置随机密码</button>{actor.role==='superadmin'&&<button onClick={()=>setEditor({type:'deleteAccount',account:r})}>删除未绑定赛事裁判</button>}</>:null}]}/></section>}
 {state&&s&&snap&&tab==='现场'&&<section className="panel desktop-floor">
  <div className="section-title v2-toolbar"><div><h2>{isAdmin?'棋盘总览':'我的棋盘'}</h2><p>{isAdmin?(s.running?'自动补台已开启':'自动补台已暂停')+' · 选手休息 '+(event.restMinutes??3)+' 分钟':'仅显示与你的账号绑定的棋盘。'}</p></div>
   {isAdmin&&<div className="toolbar-actions">
    <button className="button secondary small v2-wide-toggle" onClick={()=>setScreenMode(v=>!v)}>{screenMode?'退出一屏总览':'一屏总览（宽屏）'}</button>
    <button className="button secondary small" onClick={()=>setEditor({type:'configure',counts:s.counts,bindings:s.bindings})}>棋盘与裁判</button>
    <button className="button secondary small" onClick={()=>setEditor({type:'rest',minutes:event.restMinutes??3})}>休息设置</button>
    <button className="button primary small" disabled={busy||offline} onClick={()=>void run(()=>command({type:s.running?'pause':'start'}))}>{s.running?'暂停自动补台':'启动自动补台'}</button>
   </div>}
  </div>
  <div className="v2-tables">{(['gomoku','junqi'] as const).flatMap(sp=>Array.from({length:s.counts[sp]},(_,i)=>{
   const table=i+1,key=tableKey(sp,table);
   if(!isAdmin&&!s.bindings[actor.id]?.includes(key))return null;
   const assigned=s.assignments.find(a=>a.sport===sp&&a.table===table&&occupied(a));
   const held=snap.settings.heldTables.includes(key);
   const staffed=Object.values(s.bindings).some(keys=>keys.includes(key));
   const status=assigned?(assigned.status==='called'?'等待到桌':'正在比赛'):held?'暂停补台':staffed?'空闲':'缺少裁判';
   const match=assigned&&buildBracket(state.tournaments[sp]).flat().find(m=>m.id===assigned.match);
   return <article key={key} className={`desktop-table ${sp} ${assigned?.status??'idle'}`}>
    <div className="desktop-table-head"><strong>{tableName(sp,table)}</strong><span>{status}</span></div>
    {assigned?<><div className="desktop-duel"><b>{name(sp,assigned.players[0])}</b><span>VS</span><b>{name(sp,assigned.players[1])}</b></div><p>{assigned.match} · {match?.bestOf===3?'三局两胜':'一局定胜负'}</p></>:<p className="desktop-table-empty">{held?'本桌暂缓安排':staffed?'等待可上场对局':'请分配裁判'}</p>}
    <div className="desktop-table-actions">
     {assigned?.status==='called'&&<button className="button primary small" disabled={busy} onClick={()=>void run(()=>command({type:'begin',assignment:assigned.id}))}>双方到齐，开赛</button>}
     {assigned&&(isAdmin||assigned.status==='playing')&&<button className="button secondary small" onClick={()=>openScore(sp,assigned.match)}>录入逐局比分</button>}
     {isAdmin&&<details><summary>桌务操作</summary><div>
      {assigned?.status==='called'&&<button className="button secondary small" onClick={()=>void run(()=>command({type:'cancel',assignment:assigned.id}))}>取消此场叫号并暂缓</button>}
      <button className="button secondary small" onClick={()=>void run(()=>saveSettings({...snap.settings,heldTables:held?snap.settings.heldTables.filter(k=>k!==key):[...snap.settings.heldTables,key]}))}>{held?'恢复此桌补台':'暂停此桌补台'}</button>
      {!assigned&&<button className="button secondary small" onClick={()=>{navigate('候场');setSport(sp);setTargetTable(table);}}>选择对局安排此桌</button>}
     </div></details>}
    </div>
   </article>;
  }))}</div>
 </section>}
 {state&&s&&snap&&<>
 {(tab==='候场'||tab==='对阵')&&<section className='panel desktop-fixtures'><div className='desktop-fixture-toolbar'><h2>{tab==='候场'?'候场与抽签':'晋级赛程'}</h2>{tab==='对阵'&&<button className='button secondary small' onClick={()=>setGraph(v=>!v)}>{graph?'查看对局表':'查看晋级树'}</button>}{isAdmin&&!offline&&<button disabled={busy||state.tournaments[sport].seeds.length>0} onClick={()=>setEditor({type:'draw',sport,priority:[]})}>首次随机抽签并锁定</button>}{isAdmin&&!!state.tournaments[sport].seeds.length&&<button className='button secondary small' onClick={()=>setDrawView(sport)}>查看抽签过程</button>}</div>{tab==='候场'&&isAdmin&&<label>手动安排的目标棋盘<select value={targetTable} onChange={e=>setTargetTable(Number(e.target.value))}>{Array.from({length:s.counts[sport]},(_,i)=><option key={i} value={i+1}>{tableName(sport,i+1)}</option>)}</select></label>}{tab==='对阵'&&graph?<div className="desktop-bracket-wrap"><div className="desktop-bracket"><FitBracket t={state.tournaments[sport]} onRecord={openScore}/></div></div>:<DataTable label="候场与对阵"  rows={tab==='候场'?candidates(state,snap.settings).filter(r=>r.sport===sport):buildBracket(state.tournaments[sport]).flat().map(match=>({sport,match,reason:match.resolved?'已结束':match.ready?'':'等待上游晋级',restUntil:0,played:0,position:0}))} rowKey={r=>r.match.id} columns={[{title:'场次',cell:r=>r.match.id+' · '+r.match.label},{title:'双方',cell:r=>name(sport,r.match.a.id)+' / '+name(sport,r.match.b.id)},{title:'赛制 / 状态',cell:r=>r.match.bestOf+'局制 · '+(r.reason||'可安排')+(r.restUntil>Date.now()?'（'+Math.ceil((r.restUntil-Date.now())/1000)+'秒）':'')},{title:'操作',cell:r=><>{isAdmin&&r.reason==='管理员暂停此场'&&<button onClick={()=>void run(()=>saveSettings({...snap.settings,heldMatches:snap.settings.heldMatches.filter(k=>k!==sport+':'+r.match.id)}))}>恢复候场</button>}{isAdmin&&!r.match.resolved&&<button disabled={!!r.reason&&r.reason!=='已分配棋盘'} onClick={()=>setEditor({type:'assign',sport,match:r.match.id,table:targetTable})}>指定棋盘</button>}{isAdmin&&r.match.ready&&<button onClick={()=>openScore(sport,r.match.id)}>录分 / 核对</button>}</>} ]}/>}</section>}
 {tab==='选手'&&isAdmin&&<section className="panel">
  <div className="section-title"><div><h2>参赛名单</h2><p>{SPORT_NAMES[sport]} · {state.tournaments[sport].players.length} 位选手</p></div><div className="toolbar-actions"><input aria-label="搜索参赛选手" placeholder="姓名、学号或学院" value={playerQuery} onChange={e=>setPlayerQuery(e.target.value)}/><button className="button primary small" disabled={offline} onClick={()=>setEditor({type:'import'})}>导入报名</button></div></div>
  <DataTable label="参赛名单" rows={state.tournaments[sport].players.filter(p=>[p.name,p.studentId,p.college].some(v=>v.includes(playerQuery.trim())))} rowKey={p=>p.id} columns={[{title:'姓名',cell:p=>p.name},{title:'学号',cell:p=>p.studentId},{title:'学院',cell:p=>p.college},{title:'性别',cell:p=>p.gender||'—'}]}/>
 </section>}
 {tab==='规则'&&isAdmin&&<Rules tournament={state.tournaments[sport]} onConfigure={offline?undefined:()=>setEditor({type:'rules',sport})} onMode={offline?undefined:mode=>void run(()=>command({type:'mode',sport,mode}))}/>}
 {tab==='记录'&&isAdmin&&<section className="panel"><div className="section-title"><h2>近期操作</h2></div><DataTable label="操作记录" rows={state.audit??[]} rowKey={row=>row.id} columns={[{title:'时间',cell:row=>new Date(row.time).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})},{title:'操作',cell:row=>row.message}]}/></section>}
 {tab==='奖品'&&isAdmin&&<>
  <div className="prizes-intro"><h2>冠军 · 亚军 · 季军</h2><p>{SPORT_NAMES[sport]}奖项与签收</p></div>
  <div className="prize-grid">{state.prizes[sport].map((prize,index)=>{
   const t=state.tournaments[sport],rules=tournamentRules(t),awards=standings(t);
   if(index===2&&rules.bronzeCount===0)return null;
   const winners=index===0?[awards.champion]:index===1?[awards.runnerUp]:awards.bronze;
   return <PrizeCard key={sport+'-'+index} prize={prize} index={index} bronzeCount={rules.bronzeCount} names={winners.filter(Boolean).map(id=>name(sport,id))} readonly={offline} onError={setMessage} onSave={async value=>{await run(()=>command({type:'prizes',sport,prizes:state.prizes[sport].map((p,i)=>i===index?value:p)}));return true;}}/>;
  })}</div>
  <section className="panel desktop-panel"><ReportActions label={SPORT_NAMES[sport]+'奖品签收表'} build={()=>prizeReceipt(state,sport)} showCopy={false}/></section>
 </>}
 {tab==='播报'&&isAdmin&&<DesktopBroadcast rows={audio} settings={snap.settings} speaker={speaker} offline={offline} message={message} onSpeaker={setSpeaker}
  onSettings={next=>void run(()=>saveSettings(next))} onPlay={id=>void play(id)} onStop={()=>manualAudio.current?.abort()}
  onStopAutomatic={()=>void run(()=>saveSettings({...snap.settings,resultsEnabled:false,callsEnabled:false}))}/>}
 {tab==='资料与应急'&&isAdmin&&<section className='panel desktop-panel desktop-docs'><h2>备份、打印与故障接管</h2><button disabled={offline} onClick={()=>void run(async()=>setBackupHistory(await api('/events/'+id+'/backups')))}>查看服务器备份记录</button>{backupHistory.length>0&&<DataTable label='服务器备份记录' rows={backupHistory} rowKey={r=>r.id} columns={[{title:'版本 / 时间',cell:r=>r.version+' / '+new Date(r.created_at).toLocaleString('zh-CN')},{title:'文件副本',cell:r=>r.file_written_at?'已保存到服务器备份卷':'数据库快照'},{title:'操作',cell:r=><button onClick={()=>void run(async()=>{const p=await api('/events/'+id+'/backups/'+r.id);download('历史完整备份-'+id+'-'+r.version+'.json',new Blob([JSON.stringify(p)],{type:'application/json'}));})}>下载此份完整JSON</button>}]}/>}<a href='/emergency-workbench.html' download>下载离线应急工作台（独立HTML，断网双击打开）</a><button onClick={()=>setEditor({type:'event',event})}>赛事资料与自动备份设置</button><p>本机每次确认同步后保存完整快照。离线接管保留原签位，并单独记录人工安排和录分；恢复联网后不会自动覆盖云端。</p><button onClick={()=>void run(exportBackup)}>下载完整JSON备份</button><button onClick={()=>void run(emergency)} disabled={offline}>断网应急接管</button><button onClick={()=>void run(async()=>{const p=await api('/events/'+id+'/backup');download('服务器备份-'+id+'.json',new Blob([JSON.stringify(p)]));})} disabled={offline}>服务器立即备份</button>{offline&&<button onClick={()=>void run(async()=>{await exportBackup();setOffline(false);setJournal([]);offlineBase.current=null;setMessage('离线记录已导出，请与云端版本逐场核对。未覆盖云端。');})}>导出离线记录并返回联网</button>}{backup&&<ReportActions label="应急赛程及人工记分表" build={()=>emergencyReport(backup)} showCopy={false}/>}<ReportActions label='第一轮参赛顺序' build={()=>eventReport(state,'first-round',members.map(m=>({id:m.id,display_name:m.name})))} showCopy={false}/><ReportActions label='裁判与棋盘安排' build={()=>eventReport(state,'referees',members.map(m=>({id:m.id,display_name:m.name})))} showCopy={false}/><ReportActions label="全部赛程及候场" build={()=>eventReport(state,'schedule',members.map(m=>({id:m.id,display_name:m.name})))} showCopy={false}/><ReportActions label="已确认比赛成绩" build={()=>eventReport(state,'results')} showCopy={false}/><ReportActions label="奖品签收表" build={()=>prizeReceipt(state,sport)} showCopy={false}/><label>导入应急备份到离线工作台<input type="file" accept=".json" onChange={e=>{const f=e.target.files?.[0];if(f)void run(async()=>{const p=await parseEmergency(await f.text());setId(p.eventId);setBackup(p);setSnap({state:p.state,settings:p.settings,version:p.version});setLastSync(p.lastSyncedAt);setJournal(p.offlineCommands);offlineBase.current=p.version;setOffline(true);});}}/></label></section>}
 </>}
   </main>
  </div>
  </>}
  {projected&&<Arena state={state} initialMode="both" externalBroadcast audioStatus={audioStatus} connection={connection} onExit={()=>exitScreen()} onRecord={(sp,id)=>{if(!isAdmin)return;if(id)openScore(sp,id);else{setSport(sp);exitScreen('对阵');}}} onTableRecord={openScore} onBegin={assignment=>command({type:'begin',assignment})} canRecord={isAdmin} canBrowse={isAdmin} onAwards={()=>exitScreen('奖品')} onBroadcastConsole={isAdmin?()=>exitScreen('播报'):undefined} onBackdrop={isAdmin?()=>setBackdrop(true):undefined}/>}
  {backdrop&&<BackdropPanel canUpload={isAdmin} storageKey={id} onClose={()=>setBackdrop(false)}/>}
  {drawView&&state&&<DrawStudio state={state} sport={drawView} onClose={()=>setDrawView(null)}/>}
  {projection&&announcement&&!backdrop&&<ResultBroadcast key={announcement.key} event={announcement} speakEnabled={false} onClose={()=>setAnnouncement(null)}/>}
 {editor&&<div className={`desktop-modal ${['score','verify','resetAccount','deleteAccount'].includes(editor.type)?'narrow':''}`}><section ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={editor.type==='score'?'录入成绩':editor.type==='verify'?'确认修改':'赛事操作'}><button className="button secondary small v2-close" onClick={()=>setEditor(null)}>关闭</button>{editor.type==='score'&&state?<><h2>录入对局成绩</h2><ScoreForm key={editor.sport+':'+editor.match} match={editor.matchData} players={state.tournaments[editor.sport as Sport].players} defaultReferee={actor.name} refereeMode={!isAdmin} allowEditReferee={false} allowRevoke={isAdmin} allowDecision={isAdmin} saving={busy} onBack={()=>setEditor(null)} onSave={result=>void run(()=>command({type:'score',sport:editor.sport,match:editor.match,signature:editor.signature,result,reason:result?.reason?.trim()||'现场成绩核对'}))}/></>:editor.type==='rules'&&state?<><h2>配置赛制与季军人数</h2><RulesEditor t={state.tournaments[editor.sport as Sport]} saving={busy} onSave={async t=>{await run(()=>command({type:'rules',sport:editor.sport,rules:t.rules}));return true;}}/></>:editor.type==='import'&&state?<ImportRoster onSubmit={players=>void run(()=>command({type:'roster',players}))}/>:editor.type==='resetAccount'?<div><h2>重置裁判 {editor.account.name} 的密码</h2><p>该裁判的原登录将失效。新密码仅本次返回，请在裁判管理的导出区域勾选密码后保存。</p><button disabled={busy} onClick={()=>void run(async()=>{const r=await api('/accounts/'+encodeURIComponent(editor.account.id)+'/reset',{});setCredentials(v=>({...v,[r.email]:r.password}));setEditor(null);setMessage('新密码已生成，请选择该裁判并导出密码。');})}>确认重置随机密码</button></div>:editor.type==='deleteAccount'?<div><h2>删除裁判 {editor.account.name}</h2><p>系统会检查所有赛事绑定；仍绑定赛事的裁判不能删除。</p><button disabled={busy} onClick={()=>void run(async()=>{await api('/accounts/'+encodeURIComponent(editor.account.id)+'/delete',{});setMembers(await api('/accounts'));setEditor(null);setMessage('裁判账号已停用。');})}>确认删除此裁判</button></div>:editor.type==='verify'?<form onSubmit={e=>{e.preventDefault();void run(()=>command({...editor.command,__verified:true,password:editor.password,reason:editor.reason}));}}><h2>确认本次修改</h2><p>操作：{editor.command.type} {editor.command.match??''}。输入当前赛事密码后提交；取消不会保存。</p><label>当前赛事密码<input required type='password' autoComplete='off' value={editor.password} onChange={e=>setEditor({...editor,password:e.target.value})}/></label><label>修改原因<input required minLength={2} value={editor.reason} onChange={e=>setEditor({...editor,reason:e.target.value})}/></label><button disabled={busy}>验证并提交这次修改</button></form>:editor.type==='create'?<CreateEvent draftKey={'qi-v2-event-draft:'+actor.id} passwordDraft={creationPassword} onAddRef={()=>setEditor({type:'account',role:'referee',returnToCreate:true})} members={members} onSubmit={async (value:any)=>{await api('/events',value);creationPassword.current='';setEvents(await api('/events'));setSnap(null);setBackup(null);setGrant('');setTab('总览');setId(value.id);setEditor(null);}}/>:editor.type==='account'?<form onSubmit={e=>{e.preventDefault();void run(async()=>{await api('/accounts',{...editor,id:editor.id||undefined});setCredentials(v=>({...v,[editor.email.toLowerCase()]:editor.password}));setMembers(await api('/accounts'));setEditor(editor.returnToCreate?{type:'create'}:null);});}}><h2>建立账号</h2>{['id','name','email','password'].map(key=><label key={key}>{{id:'原裁判ID（迁移时填写，可留空）',name:'姓名',email:'邮箱',password:'初始密码（至少12位）'}[key]}<input required={key!=='id'} type={key==='password'?'password':'text'} value={editor[key]??''} onChange={e=>setEditor({...editor,[key]:e.target.value})}/></label>)}<select value={editor.role??'referee'} onChange={e=>setEditor({...editor,role:e.target.value})}>{['referee','admin','superadmin'].map(r=><option key={r}>{r}</option>)}</select><button disabled={busy}>创建账号</button></form>:<CommandEditor editor={editor} state={state!} members={members} busy={busy} onChange={setEditor} submit={c=>run(()=>command(c))}/> }<p className="desktop-alert" role="alert">{message}</p></section></div>}
 </div>;
}
function CommandEditor({editor,state,members,busy,onChange,submit,embedded=false}:{embedded?:boolean;editor:any;state:State;members:any[];busy:boolean;onChange:(e:any)=>void;submit:(e:any)=>void}){
 const [bindingTable,setBindingTable]=useState<string|null>(null),[refQuery,setRefQuery]=useState('');
 const {type,sport,match}=editor,m=sport&&buildBracket(state.tournaments[sport as Sport]).flat().find(m=>m.id===match);
 const Wrapper=embedded?'div':'form';
 return <Wrapper onSubmit={e=>{e.preventDefault();submit(editor);}}><h2>{{assign:'指定对局与棋盘',score:'录入整场的逐局比分',rest:'修改休息时间',configure:'配置棋盘与裁判',prizes:'编辑具体奖品',event:'赛事资料与自动备份',draw:'确认名单与优先开赛'}[String(type)]}</h2>{m&&<p>{SPORT_NAMES[sport as Sport]} · {m.id} · {m.bestOf===1?'一局定胜负':'三局两胜'} · {state.tournaments[sport as Sport].players.find(p=>p.id===m.a.id)?.name}（A） / {state.tournaments[sport as Sport].players.find(p=>p.id===m.b.id)?.name}（B）</p>}
 {type==='draw'&&<><p>所有报名者保留签位。未到场者到现场后由裁判录弃权，不从晋级树删除。优先只改变首轮上桌顺序，不改变随机对手。</p><p>已指定优先 {editor.priority.length} 人（按添加顺序）</p><DataTable label='优先开赛选手' rows={state.tournaments[sport as Sport].players} rowKey={p=>p.id} columns={[{title:'姓名 / 学号',cell:p=>p.name+' / '+p.studentId},{title:'优先次序',cell:p=>editor.priority.includes(p.id)?editor.priority.indexOf(p.id)+1:'普通候场'},{title:'操作',cell:p=><button type='button' onClick={()=>onChange({...editor,priority:editor.priority.includes(p.id)?editor.priority.filter((id:string)=>id!==p.id):[...editor.priority,p.id]})}>{editor.priority.includes(p.id)?'移除优先':'加入优先末尾'}</button>}]}/></>}
 {type==='event'&&<>{(['name','startsAt','endsAt','venue'] as const).map(k=><label key={k}>{{name:'赛事名称',startsAt:'开始时间',endsAt:'结束时间',venue:'地点'}[k]}<input required type={k==='startsAt'||k==='endsAt'?'datetime-local':'text'} value={editor.event[k]} onChange={e=>onChange({...editor,event:{...editor.event,[k]:e.target.value}})}/></label>)}<label><input type='checkbox' checked={editor.event.autoBackup?.enabled??false} onChange={e=>onChange({...editor,event:{...editor.event,autoBackup:{intervalMinutes:10,...editor.event.autoBackup,enabled:e.target.checked}}})}/>启用自动备份</label><label>自动备份间隔（分钟）<input type='number' min={1} max={120} value={editor.event.autoBackup?.intervalMinutes??10} onChange={e=>onChange({...editor,event:{...editor.event,autoBackup:{enabled:false,...editor.event.autoBackup,intervalMinutes:Number(e.target.value)}}})}/></label></>}
 {type==='prizes'&&editor.prizes.map((p:any,i:number)=><label key={i}>{p.rank}奖品<input required value={p.name} maxLength={80} onChange={e=>onChange({...editor,prizes:editor.prizes.map((p:any,n:number)=>n===i?{...p,name:e.target.value}:p)})}/></label>)}
 {type==='assign'&&<label>目标棋盘<select value={editor.table} onChange={e=>onChange({...editor,table:Number(e.target.value)})}>{Array.from({length:state.schedule!.counts[sport as Sport]},(_,i)=><option key={i} value={i+1}>{tableName(sport,i+1)}</option>)}</select></label>}
 {type==='rest'&&<label>分钟<input type="number" min={0} max={120} value={editor.minutes} onChange={e=>onChange({...editor,minutes:Number(e.target.value)})}/></label>}


 {type==='configure'&&<>{bindingTable?<section><h3>为 {bindingTable} 选择裁判</h3><label>搜索裁判姓名或邮箱<input value={refQuery} onChange={e=>setRefQuery(e.target.value)}/></label><DataTable label='棋盘裁判选择' rows={members.filter(m=>m.role==='referee'&&!m.disabled&&(m.name+' '+m.email).toLowerCase().includes(refQuery.toLowerCase()))} rowKey={m=>m.id} columns={[{title:'姓名',cell:m=>m.name},{title:'当前棋盘',cell:m=>editor.bindings[m.id]?.join('、')||'未分配'},{title:'选择',cell:m=><button type='button' onClick={()=>{const bindings={...editor.bindings};bindings[m.id]=bindings[m.id]?.includes(bindingTable)?[]:[bindingTable];onChange({...editor,bindings});}}>{editor.bindings[m.id]?.includes(bindingTable)?'移出本桌':'安排到本桌'}</button>}]}/><button type='button' onClick={()=>setBindingTable(null)}>完成本桌选择</button></section>:(['gomoku','junqi'] as Sport[]).map(sp=><fieldset key={sp}><legend>{SPORT_NAMES[sp]}</legend><label>棋盘数<input type='number' min={1} max={30} value={editor.counts[sp]} onChange={e=>onChange({...editor,counts:{...editor.counts,[sp]:Number(e.target.value)}})}/></label>{Array.from({length:editor.counts[sp]},(_,i)=>{const key=tableKey(sp,i+1),judges=members.filter(m=>editor.bindings[m.id]?.includes(key));return <div className='v2-binding-card' key={key}><strong>{tableName(sp,i+1)}</strong><p>{judges.length?judges.map(m=>m.name).join('、'):'尚未配置裁判'}</p><button type='button' onClick={()=>{setBindingTable(key);setRefQuery('');}}>选择裁判（{judges.length}）</button></div>;})}</fieldset>)}</>}

 {!embedded&&<><label>操作原因<input required value={editor.reason??''} minLength={2} maxLength={200} onChange={e=>onChange({...editor,reason:e.target.value})}/></label><button disabled={busy}>确认保存</button></>}</Wrapper>;
}
function CreateEvent({members,onSubmit,draftKey,passwordDraft,onAddRef}:{draftKey:string;passwordDraft:{current:string};onAddRef:()=>void;members:any[];onSubmit:(v:any)=>Promise<void>}){
 const [state,setState]=useState(()=>{const draft=sessionStorage.getItem(draftKey);try{if(draft)return validateState(JSON.parse(draft).state??JSON.parse(draft)) as State;}catch{}return {...emptyState(),event:defaultEvent(),schedule:emptySchedule()};}),[id,setId]=useState(()=>{try{return JSON.parse(sessionStorage.getItem(draftKey)??'null')?.id??'event-'+Date.now();}catch{return 'event-'+Date.now();}}),[password,setPassword]=useState(passwordDraft.current),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>sessionStorage.setItem(draftKey,JSON.stringify({state,id})),[state,id,draftKey]);
 return <form onSubmit={e=>{e.preventDefault();setBusy(true);void onSubmit({id,state,password}).then(()=>sessionStorage.removeItem(draftKey)).catch(e=>setMessage(e.message)).finally(()=>setBusy(false));}}><h2>创建或迁移独立赛事</h2><button type='button' onClick={onAddRef}>添加新裁判账号</button><p>可导入旧版完整 JSON。迁移保留原签位和成绩，不覆盖已有赛事。请建立本机裁判账号并逐桌重新核对分配。</p><label>导入原系统备份<input type="file" accept=".json" onChange={e=>{const file=e.target.files?.[0];if(file)void file.text().then(raw=>{const v=JSON.parse(raw),next=validateState(v.state??v);next.event??=defaultEvent();next.schedule??=emptySchedule();next.schedule.running=false;next.schedule.bindings=Object.fromEntries(Object.entries(next.schedule.bindings).filter(([id])=>members.some(m=>m.id===id&&m.role==='referee'&&!m.disabled)));setState(next);setMessage('已保留原签位、赛程和成绩。请核对并为每桌选择当前主机的裁判；旧密码不会迁移。');}).catch(e=>setMessage(e.message));}}/></label><label>赛事标识<input value={id} pattern="[a-z0-9-]+" onChange={e=>setId(e.target.value)}/></label><label>赛事名称<input required value={state.event!.name} onChange={e=>setState({...state,event:{...state.event!,name:e.target.value}})}/></label>{(['startsAt','endsAt','venue'] as const).map(k=><label key={k}>{{startsAt:'开始时间',endsAt:'结束时间',venue:'地点'}[k]}<input required type={k==='venue'?'text':'datetime-local'} value={state.event![k]} onChange={e=>setState({...state,event:{...state.event!,[k]:e.target.value}})}/></label>)}<label>导入报名Excel（新赛事）<input type="file" accept=".xlsx,.xls" onChange={e=>{const f=e.target.files?.[0];if(f)void readRegistration(f).then(p=>{if(p.issues.length)throw new Error(p.issues.join('；'));setState({...state,tournaments:{gomoku:{...emptyTournament('gomoku'),players:p.players.gomoku},junqi:{...emptyTournament('junqi'),players:p.players.junqi}}});}).catch(e=>setMessage(e.message));}}/></label><label>当前赛事密码<input required minLength={8} type="password" value={password} onChange={e=>{setPassword(e.target.value);passwordDraft.current=e.target.value;}}/></label><label><input type="checkbox" checked={state.event?.autoBackup?.enabled??false} onChange={e=>setState({...state,event:{...state.event!,autoBackup:{enabled:e.target.checked,intervalMinutes:state.event?.autoBackup?.intervalMinutes??10}}})}/>自动备份（默认关闭）</label><label>自动备份间隔分钟<input type="number" min={1} max={120} value={state.event?.autoBackup?.intervalMinutes??10} onChange={e=>setState({...state,event:{...state.event!,autoBackup:{enabled:state.event?.autoBackup?.enabled??false,intervalMinutes:Number(e.target.value)}}})}/></label><CommandEditor embedded editor={{type:'configure',counts:state.schedule?.counts??emptySchedule().counts,bindings:state.schedule?.bindings??{}}} state={state} members={members} busy={false} onChange={v=>setState({...state,schedule:{...(state.schedule??emptySchedule()),counts:v.counts,bindings:v.bindings}})} submit={()=>{}}/><p role="alert">{message}</p><button disabled={busy}>创建赛事并保存初始备份</button></form>;
}
function ImportRoster({onSubmit}:{onSubmit:(players:ImportPreview['players'])=>void}){
 const [preview,setPreview]=useState<ImportPreview|null>(null),[error,setError]=useState('');
 return <form onSubmit={e=>{e.preventDefault();if(preview&&!preview.issues.length)onSubmit(preview.players);}}>
  <h2>导入报名名单</h2><p>请选择包含五子棋与军棋工作表的 Excel 报名表。</p>
  <label>报名 Excel<input type="file" accept=".xlsx,.xls" onChange={e=>{const file=e.target.files?.[0];setPreview(null);setError('');if(file)void readRegistration(file).then(setPreview).catch(err=>setError(err.message));}}/></label>
  {preview&&<><p>五子棋 {preview.players.gomoku.length} 人 · 军棋 {preview.players.junqi.length} 人</p>{[...preview.issues,...preview.warnings].map((item,index)=><p key={index}>{item}</p>)}</>}
  {error&&<p role="alert">{error}</p>}
  <button className="button primary" disabled={!preview||!!preview.issues.length}>确认导入名单</button>
 </form>;
}
createRoot(document.getElementById('root')!).render(<App/>);
