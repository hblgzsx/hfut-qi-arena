import {reserveResult,refreshResult,finishResultVisual,discardResult} from './broadcast-order';
import {pendingResultJobs,rememberResultJob,forgetResultJob,resultDeliveryId,resultWasDelivered} from './result-delivery';
import {flushBroadcastReceipts} from './broadcast-lease';
import {BroadcastConsole} from './BroadcastConsole';
import {setResultSpeechEnabled} from './SpeechControls';
import {AUTOMATIC_SPEECH_FAILED} from './automatic-speech';
import {signOutCurrentDevice} from './sign-out';
import {DataTable} from './DataTable';
import {RefereeManagement} from './RefereeManagement';
import {EventLobby} from './EventLobby';
import {AutoBackupPanel,useAutoBackup} from './AutoBackup';
import {backupSettings} from './event-settings';
import {FloorPanel,FloorBoard,EventGate} from './FloorPanel';
import {scheduleAction,scheduleProtected,mayScoreTable,replaceRegistration} from './schedule-actions';
import {recordReady} from './record-data';
import {PrizeReceiptPanel} from './PrizeReceiptPanel';
import {BackdropPanel} from './BackdropPanel';
import {RulesEditor} from './RulesEditor';
import {tournamentRules} from './engine';
import {EventForm} from './EventForm';
import {clearCreationDraft} from './event-creation-draft';
import {EventDeleteForm} from './EventDeleteForm';
import {assertUniqueEventName,defaultEvent,eventTime,eventIsActive} from './event-settings';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronRight, CircleHelp, ClipboardList, Clock3, Flag, GitBranch, LayoutDashboard, Medal, Monitor, Plus, Search, Settings2, ShieldCheck, Shuffle, Sparkles, Trophy, Upload, Users, X, RotateCcw, Download, ImagePlus, History, CheckCircle2, AlertTriangle, CircleDot } from 'lucide-react';
import { Board } from './Board';
import { EventClock } from './EventClock';
import { OverviewHero } from './OverviewHero';
import { ThemeToggle } from './ThemeToggle';
import { Arena, completedChanges, recoverAnnouncements, ResultBroadcast } from './Arena';
import type { Announcement } from './Arena';
import { useCloud, cloudEnabled,eventId,eventUrl } from './cloud';
import { AccountPanel } from './AccountPanel';
import { matchSignature, resultAudit,scoreReferee } from './cloud-policy';
import { QuickDecision } from './QuickDecision';
import { CloudAudit } from './CloudAudit';
import { AnnouncementQueue } from './announcement-queue';
import { ScoreForm, PrizeCard, Rules } from './EventViews';
import { RefereeWorkspace } from './RefereeWorkspace';
import { defaultQueueEnabled, resultAfterLogin } from './broadcast-policy';
import { competitionDemo, DEMO_SIZES } from './demo-fixtures';
import { bestOf, bracketSize, buildBracket, demoState, descendants, draw, emptyState, scoreGames, setResult, SPORT_NAMES, standings, validateState } from './engine';
import type { Match, Outcome, Player, Prize, Result, Sport, State, Tournament } from './engine';
import { download, exportResults, importedTournament, readRegistration } from './excel';
import type { ImportPreview } from './excel';

const KEY = 'qi-arena-v1';

const BOOT = (() => { try { if(cloudEnabled) return {state:emptyState(),error:''}; const raw = localStorage.getItem(KEY); const initial=raw?validateState(JSON.parse(raw)):demoState();if(!raw)localStorage.setItem(KEY,JSON.stringify(initial));return {state:initial,error:''}; } catch { return { state: emptyState(), error: '本地数据读取失败，未覆盖原数据。请先下载原始数据检查或恢复 JSON 备份。' }; } })();
const date = (s: string) => new Date(s).toLocaleString('zh-CN', { hour12: false });
const shortCollege = (s = '') => s.replace('学院', '').replace('计算机与信息', '计算机').replace('建筑与艺术', '建艺');
type Page = 'overview' | 'bracket' | 'players' | 'prizes' | 'rules' | 'history' | 'floor';
type Confirm = { title: string; body: string; action: () => void; label?: string };
const NAV = [{id:'floor',label:'现场调度',icon:Monitor},{ id:'overview', label:'赛事总览', icon:LayoutDashboard }, { id:'bracket', label:'晋级对阵', icon:GitBranch }, { id:'players', label:'参赛选手', icon:Users }, { id:'prizes', label:'荣誉与奖品', icon:Trophy }, { id:'rules', label:'竞赛规则', icon:BookOpen }] as const;

export function App() {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [prizeEditing,setPrizeEditing]=useState<Record<string,boolean>>({});
  const [signingOut,setSigningOut]=useState(false);
  const [broadcastConsole,setBroadcastConsole]=useState(false);
  const [callQueueEnabled,setCallQueueEnabled]=useState(false);
  const [refereeOptions,setRefereeOptions]=useState<{id:string;display_name:string;role:string}[]>([]);
  const accountWork=useRef({busy:false,unsaved:false});
  const closeAccount=()=>{if(accountWork.current.busy)return;if(accountWork.current.unsaved&&!window.confirm('仍有裁判登录信息尚未保存。离开后密码将不再显示，确认离开？'))return;setAccount(false);accountWork.current={busy:false,unsaved:false};};
  const [backdrop,setBackdrop]=useState(false),[pdfBusy,setPdfBusy]=useState(false);
  const [projection,setProjection] = useState(new URLSearchParams(location.search).has('screen'));
  const cloud=useCloud(); const [saving,setSaving]=useState(false); const [account,setAccount]=useState(false); const [announcement,setAnnouncement]=useState<Announcement|null>(null); const [queueTick,setQueueTick]=useState(0);const queue=useRef(new AnnouncementQueue<Announcement>()),previous=useRef<State|null>(null),initialRemote=useRef(false),formSignature=useRef('');
  const [queueOverride,setQueueOverride]=useState<boolean|null>(null);
  useEffect(()=>{setQueueOverride(null);setCallQueueEnabled(false);if(cloud.enabled&&!cloud.profile)return;try{const saved=JSON.parse(localStorage.getItem('qi-broadcast-queues-v1:'+eventId+':'+(cloud.profile?.id??'local'))||'null');if(saved&&typeof saved.results==='boolean'&&typeof saved.calls==='boolean'){setQueueOverride(saved.results);setCallQueueEnabled(saved.calls);}}catch{}},[cloud.profile?.id,cloud.profile?.role]);
  const queueEnabled=queueOverride??defaultQueueEnabled(cloud.profile?.role,cloud.enabled,projection);
  const [queueSince,setQueueSince]=useState(()=>Date.now());
  useLayoutEffect(()=>{setQueueSince(Date.now());},[cloud.profile?.id,cloud.profile?.role]);
  const orderedResults=useRef(new Set<string>());
  function closeAnnouncement(){if(announcement){if(resultWasDelivered(eventId,resultDeliveryId(announcement)))forgetResultJob(eventId,announcement.key);if(orderedResults.current.has(announcement.key)){finishResultVisual(eventId,announcement.key);orderedResults.current.delete(announcement.key);}}setAnnouncement(null);}
  function saveQueuePreferences(results:boolean,calls:boolean){try{localStorage.setItem('qi-broadcast-queues-v1:'+eventId+':'+(cloud.profile?.id??'local'),JSON.stringify({results,calls}));}catch{}}
  function toggleQueue(){if(!queueEnabled){setQueueSince(Date.now());queue.current=new AnnouncementQueue<Announcement>();for(const key of orderedResults.current){discardResult(eventId,key);forgetResultJob(eventId,key);}orderedResults.current.clear();}setAnnouncement(null);saveQueuePreferences(!queueEnabled,callQueueEnabled);setQueueOverride(!queueEnabled);}
  function toggleCallQueue(){saveQueuePreferences(queueEnabled,!callQueueEnabled);setCallQueueEnabled(!callQueueEnabled);}
  function manualBroadcastMode(){saveQueuePreferences(false,false);setQueueOverride(false);setCallQueueEnabled(false);setAnnouncement(null);for(const key of orderedResults.current)discardResult(eventId,key);orderedResults.current.clear();}
  useEffect(()=>{if(!canAdmin)return;const failed=(e:Event)=>{manualBroadcastMode();setBroadcastConsole(true);setNotice(((e as CustomEvent<string>).detail||'语音播放失败')+'；自动队列已暂停。记录继续接收，请在控制台手动点击播放。');};window.addEventListener(AUTOMATIC_SPEECH_FAILED,failed);return()=>window.removeEventListener(AUTOMATIC_SPEECH_FAILED,failed);},[cloud.profile?.id,cloud.profile?.role]);
  useEffect(()=>{const release=()=>{for(const key of orderedResults.current)discardResult(eventId,key);orderedResults.current.clear();};window.addEventListener('pagehide',release);return()=>{window.removeEventListener('pagehide',release);release();};},[projection,queueEnabled]);
  const canAdmin=!cloud.enabled||(cloud.profile?.role==='admin'||cloud.profile?.role==='superadmin'),canRecord=!cloud.enabled||cloud.profile?.role==='admin'||cloud.profile?.role==='superadmin'||cloud.profile?.role==='referee';
  useEffect(()=>{if(canAdmin)setResultSpeechEnabled(queueEnabled);},[canAdmin,queueEnabled]);
  useEffect(()=>{if(!canAdmin||!projection)return;const controller=new AbortController();const flush=()=>void flushBroadcastReceipts(controller.signal).catch(()=>{});flush();const timer=setInterval(flush,5000);return()=>{clearInterval(timer);controller.abort();};},[canAdmin,projection]);
  useEffect(()=>{const timer=setInterval(()=>{for(const key of orderedResults.current)refreshResult(eventId,key);},5000);return()=>clearInterval(timer);},[]);
  const [state, setState] = useState<State>(BOOT.state), stateRef = useRef(state);
  stateRef.current = state;
  const automaticBackup=useAutoBackup(state,canAdmin&&!cloud.loading,cloud.enabled,cloud.status==='云端已同步',eventId);
  type EventItem={id:string;name:string;startsAt:string;endsAt:string;revision:string};
  const [events,setEvents]=useState<EventItem[]>([]),[deletedEvents,setDeletedEvents]=useState<EventItem[]>([]),[deleteTarget,setDeleteTarget]=useState<{name:string;revision:string}|null>(null);
  const [serverOffset,setServerOffset]=useState(0),[clock,setClock]=useState(Date.now());
  async function refreshEvents(){const data=await cloud.call('events');if(Number.isFinite(data.serverNow))setServerOffset(data.serverNow-Date.now());setEvents(data.events??[]);setDeletedEvents(data.deletedEvents??[]);return data.events??[];}
  useEffect(()=>{if(!cloud.profile||!['admin','superadmin','referee'].includes(cloud.profile.role))return;const load=()=>void refreshEvents().catch(()=>{});load();const interval=setInterval(load,10000);return()=>clearInterval(interval);},[cloud.profile?.id,state.revision]);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const activeEvents=events.filter(e=>eventIsActive(e,clock+serverOffset));
  const refereeActive=!cloud.unavailable&&activeEvents.some(e=>e.id===eventId);
  const hasSelectedEvent=!cloud.enabled||(!cloud.loading&&!cloud.unavailable&&new URLSearchParams(location.search).get('event')===eventId);
  const isLobby=cloud.enabled&&canAdmin&&!hasSelectedEvent;
  useEffect(()=>{if(cloud.profile?.role==='referee'&&!refereeActive&&activeEvents.length)location.replace(eventUrl(activeEvents[0].id));},[cloud.profile?.role,refereeActive,activeEvents.map(e=>e.id).join(',')]);
  const [sport, setSport] = useState<Sport>('gomoku'), [page, setPage] = useState<Page>(projection ? 'bracket' : 'overview');
  const [notice, setNotice] = useState(BOOT.error), [error, setError] = useState(BOOT.error), [modal, setModal] = useState<'import'|'record'|'settings'|'decision'|'event-new'|'event-edit'|'rules-config'|'event-trash'|null>(null);
  const [preview, setPreview] = useState<ImportPreview|null>(null), [busy, setBusy] = useState(false), [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string|null>(null), [confirm, setConfirm] = useState<Confirm|null>(null), [celebrate, setCelebrate] = useState(false);
  const [zoom, setZoom] = useState(1), [activeRound, setActiveRound] = useState<number|'all'>('all');
  useEffect(()=>{if(modal==='event-new'&&cloud.enabled)void cloud.call('members').then(data=>setRefereeOptions((data.profiles??[]).filter((p:{role:string})=>p.role==='referee'))).catch(e=>setNotice(e.message));},[modal,cloud.enabled]);
  const uploadRef = useRef<HTMLInputElement>(null), restoreRef = useRef<HTMLInputElement>(null);
  const event=state.event??defaultEvent();
  const tournament = state.tournaments[sport];
  const { rounds, matches, podium } = useMemo(() => {
    const rounds = buildBracket(tournament);
    return { rounds, matches: rounds.flat(), podium: standings(tournament) };
  }, [tournament]);
  const player = (id: string | null) => tournament.players.find(p => p.id === id);
  const ready = matches.filter(m => m.ready && !m.resolved), done = matches.filter(m => m.resolved && !m.bye).length;
  const eventFinished = !!rounds.length&&matches.every(m=>m.resolved);
  const allCount = matches.length ? matches.filter(m=>!m.bye).length : Math.max(0, tournament.players.length - 1), currentRound = rounds.findIndex(r => r.some(m => !m.resolved));
  const flash = (text: string) => { setNotice(text); setTimeout(() => setNotice(''), 4500); };
  async function signOut(){if(signingOut||saving)return;setSigningOut(true);try{const message=await signOutCurrentDevice();setAccount(false);setBroadcastConsole(false);setCallQueueEnabled(false);setQueueOverride(false);setAnnouncement(null);setModal(null);setProjection(false);accountWork.current={busy:false,unsaved:false};await cloud.refresh();flash(message);}catch(e){flash('退出失败：'+(e as Error).message);}finally{setSigningOut(false);}}
  useEffect(()=>{if(cloud.remote){if(!initialRemote.current){previous.current=cloud.remote;initialRemote.current=true;}setState(cloud.remote);}},[cloud.remote]);
  useLayoutEffect(()=>{if(previous.current){const changes=queue.current.reserve(completedChanges(previous.current,state).filter(e=>e.match.bestOf===3));for(const event of changes)if(canAdmin&&queueEnabled&&resultAfterLogin(event.match.result?.updatedAt,queueSince)){rememberResultJob(eventId,event.key);if(projection){reserveResult(eventId,event.key);orderedResults.current.add(event.key);}}if(changes.length)setTimeout(()=>{queue.current.append(changes);setQueueTick(n=>n+1);},2000);}previous.current=state;},[state]);
  useEffect(()=>{if(!canAdmin||!queueEnabled||!projection||cloud.loading||(cloud.enabled&&state!==cloud.remote))return;const jobs=pendingResultJobs(eventId),valid=recoverAnnouncements(state).filter(e=>e.match.bestOf===3&&resultAfterLogin(e.match.result?.updatedAt,queueSince)),keys=new Set(valid.map(e=>e.key));for(const key of jobs)if(!keys.has(key)){forgetResultJob(eventId,key);discardResult(eventId,key);orderedResults.current.delete(key);}const recovered=valid.filter(e=>jobs.includes(e.key)&&!resultWasDelivered(eventId,resultDeliveryId(e)));for(const e of recovered)if(!orderedResults.current.has(e.key)){reserveResult(eventId,e.key);orderedResults.current.add(e.key);}const missing=queue.current.reserve(recovered);if(missing.length){queue.current.append(missing);setQueueTick(n=>n+1);}},[state,projection,queueEnabled,queueSince,canAdmin,cloud.loading]);
  useEffect(()=>{if(!queueEnabled||(!projection&&canAdmin))return;if(!announcement){const event=queue.current.next(event=>{const t=stateRef.current.tournaments[event.sport];const valid=event.match.bestOf===3&&resultAfterLogin(event.match.result?.updatedAt,queueSince)&&t.drawnAt===event.drawnAt&&t.results[event.match.id]?.updatedAt===event.match.result?.updatedAt;if(!valid){if(orderedResults.current.has(event.key))discardResult(eventId,event.key);forgetResultJob(eventId,event.key);orderedResults.current.delete(event.key);}return valid;});if(event){if(projection&&canAdmin){rememberResultJob(eventId,event.key);if(!orderedResults.current.has(event.key)){reserveResult(eventId,event.key);orderedResults.current.add(event.key);}}setAnnouncement(event);}}},[queueTick,announcement,queueEnabled,queueSince,projection,canAdmin]);
  useEffect(()=>{if(!announcement)return;const t=state.tournaments[announcement.sport];if(t.drawnAt!==announcement.drawnAt||t.results[announcement.match.id]?.updatedAt!==announcement.match.result?.updatedAt){forgetResultJob(eventId,announcement.key);discardResult(eventId,announcement.key);orderedResults.current.delete(announcement.key);setAnnouncement(null);}},[state,announcement]);
  useEffect(() => {
    if(cloud.enabled)return;
    const sync = (e: StorageEvent) => { if (e.key !== KEY || !e.newValue) return; try { const next = validateState(JSON.parse(e.newValue)); setState(next); if (!projection) flash('赛事已同步另一窗口的更新。'); } catch { setError('另一窗口的数据异常，请检查备份。'); } };
    window.addEventListener('storage', sync); return () => window.removeEventListener('storage', sync);
  }, [projection]);
  useEffect(() => { setSearch(''); setActiveRound('all'); }, [sport, page]);
  async function commit(next: State, message: string, eventSport = sport): Promise<boolean> {
    if (!canAdmin || error) { flash('当前页面不可修改数据，请先恢复有效备份。'); return false; }
    if(cloud.enabled){setSaving(true);try{
      let password='',reason='';
      if(scheduleProtected(stateRef.current,next)){
        password=window.prompt('修改既定抽签或顺序，请输入当前赛事密码')??'';
        if(!password)return false;
        reason=window.prompt('请填写修改原因')??'';
        if(reason.trim().length<2)return false;
      }
      const updated=await cloud.replace(validateState(next),stateRef.current.revision,message,eventSport,password,reason);setState(updated);flash(message);return true;}catch(e){flash((e as Error).message);void cloud.refresh();return false;}finally{setSaving(false);}}
    try {
      const stored = localStorage.getItem(KEY);
      if (stored && JSON.parse(stored).revision !== stateRef.current.revision) { setState(validateState(JSON.parse(stored))); throw new Error('另一窗口已更新赛事，请检查最新内容后重新操作。'); }
      const updated: State = { ...validateState(next), revision: crypto.randomUUID(), audit: [{ id: crypto.randomUUID(), time: new Date().toISOString(), sport: eventSport, message }, ...next.audit].slice(0, 200) };
      localStorage.setItem(KEY, JSON.stringify(updated)); setState(updated); flash(message); return true;
    } catch (e) { flash((e as Error).message.includes('quota') ? '存储空间不足，请缩小奖品图片并先下载备份。' : (e as Error).message); return false; }
  }
  function updateTournament(t: Tournament, message: string) { return commit({ ...state, tournaments: { ...state.tournaments, [sport]: t } }, message); }
  function chooseMatch(id:string){formSignature.current=matchSignature(stateRef.current,sport,id);setSelected(id);}
  function record(id?: string) {
    if(!canRecord){setAccount(true);return;}
    if(id&&cloud.profile?.role==='referee'&&!mayScoreTable(stateRef.current,cloud.profile.id,sport,id))return flash('只能录入自己负责棋盘的对局。');
    if(id)formSignature.current=matchSignature(stateRef.current,sport,id);
    setSelected(id??null);setSearch('');setModal('record');
  }
  async function beginTable(assignment:string){
    if(!canRecord)throw new Error('请先登录管理员或负责本桌的裁判账号。');
    const current=stateRef.current,a=current.schedule?.assignments.find(a=>a.id===assignment);
    if(!a||a.status!=='called')throw new Error('叫号已变化，请核对最新棋盘状态。');
    if(cloud.profile?.role==='referee'&&!mayScoreTable(current,cloud.profile.id,a.sport,a.match))throw new Error('只能确认自己负责棋盘的对局。');
    if(cloud.enabled){const data=await cloud.call('schedule',{command:{type:'begin',assignment},expectedRevision:current.revision});if(data?.state){const next=validateState(data.state);stateRef.current=next;setState(next);}await cloud.refresh();}
    else if(!await commit(scheduleAction(current,{type:'begin',assignment}),'已确认双方到齐并开赛：'+a.match,a.sport))throw new Error('开赛确认未保存，请核对最新赛况。');
  }
  function arenaRecord(s:Sport,id?:string){
    if(!canRecord){setAccount(true);return;}
    if(id&&cloud.profile?.role==='referee'&&!mayScoreTable(stateRef.current,cloud.profile.id,s,id))return flash('只能操作自己负责棋盘的对局。');
    setSport(s);setSelected(id??null);formSignature.current=id?matchSignature(stateRef.current,s,id):'';setSearch('');setModal(id&&canAdmin?'decision':'record');
  }
  function arenaTableRecord(s:Sport,id:string){
    if(!canRecord){setAccount(true);return;}
    if(cloud.profile?.role==='referee'&&!mayScoreTable(stateRef.current,cloud.profile.id,s,id))return flash('只能操作自己负责棋盘的对局。');
    arenaRecord(s,id);setModal('record');
  }
  function exitArena(){if(document.fullscreenElement)void document.exitFullscreen();history.replaceState(null,'',location.pathname+'?event='+eventId);setProjection(false);setPage('bracket');}
  function enterArena(){setProjection(true);setPage('bracket');history.replaceState(null,'',location.pathname+'?event='+eventId+'&screen=1');}
  function saveResult(id: string, result: Result | null) {
    if(result&&(!cloud.enabled||cloud.profile?.role==='superadmin'))result={...result,referee:scoreReferee(tournament.results[id],'superadmin','超级管理员')};
    try {
      const next = setResult(tournament, id, result);
      const apply = async () => { const before = standings(tournament).champion; if(cloud.enabled){setSaving(true);try{const updated=await cloud.score(sport,id,result,formSignature.current);setState(updated);flash('成绩已同步云端');}catch(e){flash((e as Error).message);void cloud.refresh();return;}finally{setSaving(false);}}else if (!await updateTournament(next, resultAudit(state,sport,id,result,cloud.profile?.display_name??'本地超级管理员'))) return; setModal(null); setPage('bracket'); if (standings(next).champion && !before) { setCelebrate(true); setTimeout(() => setCelebrate(false), 5000); } };
      const affected = descendants(tournament, id).filter(k => tournament.results[k]);
      if (affected.length) setConfirm({ title: '重新计算后续晋级', body: `修改 ${id} 将清除 ${affected.join('、')} 的已录成绩，并根据新结果重新生成晋级选手。请核对后继续。`, action: apply, label: '确认修改并重新计算' }); else apply();
    } catch (e) { flash((e as Error).message); }
  }
  function doDraw() {
    if(cloud.enabled){setPage('floor');flash('请在检录与抽签中确认全部报名与优先顺序；未报到者保留签位，现场按弃权录入。');return;}
    if(!canAdmin)return flash('仅管理员可以抽签。');
    if (tournament.players.length < 2) return flash('至少需要 2 名选手，请先导入报名表。');
    setConfirm({ title: tournament.seeds.length ? '重新抽签' : '启动公平随机抽签', body: tournament.seeds.length ? '重新抽签会清空本项目全部成绩、晋级与获奖结果。建议先下载备份。' : `${tournament.players.length} 名选手将进入 ${bracketSize(tournament.players.length)} 个签位，首轮安排 ${bracketSize(tournament.players.length)-tournament.players.length} 个轮空。抽签后锁定名单，采用 ${sport === 'junqi' ? tournament.mode === 'flip' ? '翻棋' : '布局' : '五子棋'} 规则。`, label: '确认并开始抽签', action: async () => { try { if (!await updateTournament(draw(tournament), '随机抽签完成 · 对阵已生成')) return; setPage('bracket'); setCelebrate(true); setTimeout(()=>setCelebrate(false),2400); } catch(e) { flash((e as Error).message); } } });
  }
  async function onImport(file?: File) { if (!file) return;if(!canAdmin)return flash('仅管理员可以导入报名表。'); setBusy(true); try { setPreview(await readRegistration(file)); setModal('import'); } catch (e) { flash((e as Error).message); } finally { setBusy(false); if(uploadRef.current) uploadRef.current.value=''; } }
  function applyImport() {
    if (!preview || preview.issues.length) return;
    const p = preview;
    setConfirm({ title:'替换两项目报名名单', body:'将使用此次导入的五子棋、军棋名单，清除两项目现有抽签与成绩。奖品设置会保留。请先下载备份。', label:'确认导入名单', action: async () => { try{if(!await commit(replaceRegistration(stateRef.current,{ gomoku: {...importedTournament('gomoku', p.players.gomoku),rules:stateRef.current.tournaments.gomoku.rules}, junqi: {...importedTournament('junqi', p.players.junqi),rules:stateRef.current.tournaments.junqi.rules} }), `已导入 ${p.fileName}`))return; setModal(null); setPage('players'); setPreview(null);}catch(e){flash((e as Error).message);} } });
  }
  async function restore(file?: File) {
    if (!file || !canAdmin) return;
    try { if(file.size>8*1024*1024) throw new Error('备份文件超过 8 MB。'); const next = validateState(JSON.parse(await file.text())); setConfirm({ title:'恢复赛事备份', body:'将完整替换当前名单、赛程、成绩和奖品。恢复前建议下载当前备份。', label:'确认恢复', action:async()=>{ if(cloud.enabled){if(await commit(next,'已恢复赛事备份')){setError('');setModal(null);}return;}try { const updated={...next,revision:crypto.randomUUID()}; localStorage.setItem(KEY,JSON.stringify(updated)); setState(updated); setError(''); setModal(null); flash('赛事备份已恢复。'); } catch { flash('备份恢复失败，可能是存储空间不足。'); } } }); } catch(e) { flash((e as Error).message); } finally { if(restoreRef.current) restoreRef.current.value=''; }
  }
  function backup() { download(`弈境-赛事备份-${new Date().toISOString().slice(0,10)}.json`,new Blob([JSON.stringify(validateState(structuredClone(state)),null,2)],{type:'application/json'})); }
  async function exportPdf(){if(!canAdmin||pdfBusy)return;setPdfBusy(true);try{const {createRecordPdf}=await import('./record-pdf');const bytes=await createRecordPdf(stateRef.current,sport);download(event.name+'-'+SPORT_NAMES[sport]+'-比赛记录表.pdf',new Blob([bytes as BlobPart],{type:'application/pdf'}));}catch(err){flash((err as Error).message);}finally{setPdfBusy(false);}}
  async function exportScores() {
    if (!matches.length) return flash('请先生成对阵。');
    try { await exportResults(tournament,matches.map(m=>({ 场次:m.id, 轮次:m.label, 赛制:m.bestOf===1?'一局定胜负':'三局两胜', 选手A:player(m.a.id)?.name??'', 学号A:player(m.a.id)?.studentId??'', 选手B:player(m.b.id)?.name??'', 学号B:player(m.b.id)?.studentId??'', 局分:m.result?.kind==='played'?m.score.join(':'):'', 逐局记录:m.result?.games.join(',')??'', 先手:m.result?.first??'', 获胜者:player(m.winner)?.name??'', 状态:m.bye?'轮空':m.result?.kind==='double'?'双方取消资格':m.result?.kind==='forfeit'?'弃权判定':m.resolved?'已结束':m.ready?'待赛':'待定', 裁判:m.result?.referee??'', 说明:m.result?.reason??'' }))); } catch(e) { flash(`导出失败：${(e as Error).message}`); }
  }
  const setSportView = (s:Sport)=> {setSport(s);setZoom(1);};
  const pageTitle = NAV.find(n=>n.id===page)?.label ?? '操作记录';
  const isDemo = tournament.demo;
  function loadCompetitionDemo(count:number){setConfirm({title:'载入 '+count+' × 2 人竞赛演示',body:'将当前两项目替换为虚拟名单、演示赛程与成绩。此操作不会创建真实账号。请先下载当前赛事备份。',label:'确认载入演示',action:()=>{void commit({...competitionDemo(count),event},'已载入 '+count+' × 2 人演示赛事');setModal(null);}});}

  if(cloud.locked&&cloud.profile?.role==='referee')return <><EventGate call={cloud.call} onChanged={()=>void cloud.refresh()} onAccount={()=>setAccount(true)}/>{account&&<Modal title="裁判账号" subtitle="账号与登录状态" close={closeAccount}><AccountPanel profile={cloud.profile} call={cloud.call} onChanged={()=>void cloud.refresh()}/></Modal>}</>;
  if(account&&cloud.enabled&&canAdmin&&cloud.profile)return <RefereeManagement profile={cloud.profile} call={cloud.call} onBack={closeAccount} onChanged={()=>void cloud.refresh()} onWorkState={(busy,unsaved)=>{accountWork.current={busy,unsaved};}}/>;
  if(backdrop)return <BackdropPanel canUpload={canAdmin} onClose={()=>setBackdrop(false)}/>;
  if(cloud.profile?.role==='referee'&&(!projection||!refereeActive))return <><RefereeWorkspace userId={cloud.profile.id} onBegin={async assignment=>{await cloud.call('schedule',{command:{type:'begin',assignment},expectedRevision:stateRef.current.revision});await cloud.refresh();}} active={refereeActive} events={activeEvents} state={state} name={cloud.profile.display_name} connection={cloud.status} queueEnabled={queueEnabled} onToggleQueue={toggleQueue} onRefresh={()=>{void cloud.refresh();void refreshEvents().catch(()=>{});}} onAccount={()=>setAccount(true)} onWatch={enterArena} onSelect={(s,m)=>{setSport(s);setSelected(m.id);formSignature.current=matchSignature(stateRef.current,s,m.id);setModal('record');}} form={refereeActive&&modal==='record'&&selected&&matches.find(m=>m.id===selected)?<ScoreForm defaultReferee={cloud.profile.display_name} refereeMode saving={saving} key={sport+'-'+selected} match={matches.find(m=>m.id===selected)!} players={tournament.players} onBack={()=>{setModal(null);setSelected(null);}} onSave={r=>saveResult(selected,r)}/>:null}/>{account&&<Modal title="裁判账号" subtitle="账号与登录状态" close={closeAccount}><AccountPanel onWorkState={(busy,unsaved)=>{accountWork.current={busy,unsaved};}} profile={cloud.profile} call={cloud.call} onChanged={()=>void cloud.refresh()}/></Modal>}{notice&&<div className="toast" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="关闭提示"><X size={15}/></button></div>}{announcement&&queueEnabled&&refereeActive&&<ResultBroadcast key={announcement.key} event={announcement} speakEnabled={false} onClose={closeAnnouncement}/>}</>;
  return <div className={`app ${projection?'projection':''} ${saving?'saving':''} ${cloud.enabled&&!canAdmin?'viewer-mode':''}`}>
    {!projection && <aside className="sidebar" data-tools-open={toolsOpen}>
      <a className="brand" href={import.meta.env.BASE_URL} aria-label="弈境首页"><span className="brand-mark"><span/><span/><span/><span/></span><div><strong>弈境<span> QI ARENA</span></strong><small>棋类赛事工作台</small></div></a>
      <button type="button" className="mobile-tools" aria-expanded={toolsOpen} aria-controls="workspace-tools" onClick={()=>setToolsOpen(!toolsOpen)}><Settings2 size={16}/>赛事工具</button>
      {canAdmin&&hasSelectedEvent&&<nav><button onClick={()=>{setBroadcastConsole(true);setToolsOpen(false);}}><Monitor size={18}/>播报控制台</button></nav>}
      {canAdmin&&events.length>0&&<label className="event-switch">当前竞赛<select aria-label="切换竞赛" value={events.some(e=>e.id===eventId)?eventId:''} onChange={e=>{if(e.target.value)location.assign(eventUrl(e.target.value));}}><option value="" disabled>请选择竞赛</option>{events.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>}<div className="workspace-label">赛事工作台 <span>{event.startsAt.slice(0,4)}</span></div>
      <nav>{NAV.filter(n=>(canAdmin||n.id!=='players')&&(n.id!=='floor'||hasSelectedEvent)&&(!isLobby||n.id==='overview')).map(n=><button key={n.id} className={page===n.id?'active':''} aria-label={n.id==='floor'&&!canAdmin?'棋盘现场总览':n.label} aria-current={page===n.id?'page':undefined} onClick={()=>{setPage(n.id);setToolsOpen(false);}}><n.icon size={18}/>{n.id==='floor'&&!canAdmin?'棋盘现场总览':n.label}</button>)}</nav>
      {!isLobby&&<div className="sidebar-event sidebar-university"><img src={`${import.meta.env.BASE_URL}brand/hfut-sidebar.svg`} alt="合肥工业大学校徽"/><strong>合肥工业大学</strong><span>{event.name}</span><div className="event-date"><Clock3 size={13}/>{eventTime(event)}</div></div>}
      <div className="sidebar-bottom" id="workspace-tools"><button onClick={()=>setBackdrop(true)}><Monitor size={17}/>颁奖背景 / PPTX</button>{canAdmin&&<button onClick={()=>setModal('event-new')}><Plus size={17}/>添加竞赛</button>}{canAdmin&&<><button onClick={()=>setAccount(true)}><Users size={17}/>裁判与权限管理</button><button onClick={()=>hasSelectedEvent?setPage('history'):setModal('event-trash')}><History size={17}/>{hasSelectedEvent?'操作记录':'已删除竞赛'} <ChevronRight size={14}/></button>{hasSelectedEvent&&<button onClick={()=>setModal('settings')}><Settings2 size={17}/>赛事设置与备份</button>}</>}<div className="profile"><div className="avatar">弈</div><div><b>赛事管理工作台</b><small><span className="dot"/> {cloud.enabled?'云端运行 · 实时同步':'本地运行 · 自动保存'}</small></div><ShieldCheck size={17}/></div></div>
    </aside>}
    {projection&&<Arena state={state} initialSport={sport} onExit={exitArena} onRecord={arenaRecord} onTableRecord={arenaTableRecord} onBegin={beginTable} userId={cloud.profile?.role==='referee'?cloud.profile.id:undefined} onAwards={()=>{exitArena();setPage('prizes');}} canRecord={canRecord} connection={cloud.status} queueEnabled={queueEnabled} onToggleQueue={toggleQueue} onBackdrop={()=>setBackdrop(true)} onBroadcastConsole={canAdmin&&hasSelectedEvent?()=>setBroadcastConsole(true):undefined} callQueueEnabled={callQueueEnabled&&canAdmin} queueSince={queueSince}/>}
    <div className="main-shell" data-sport={sport} style={projection?{display:'none'}:undefined}>
      <header className="topbar"><div className="breadcrumb">{isLobby?'赛事中心':event.name} <ChevronRight size={14}/><b>{projection?'现场大屏':pageTitle}</b></div><div className="topbar-right"><EventClock offset={serverOffset} showDate/><span className="local-badge"><i/> {cloud.status}</span>{canAdmin&&hasSelectedEvent&&<button className="button secondary small" onClick={()=>setBroadcastConsole(true)}>播报控制台</button>}<button className="button secondary small" onClick={()=>setAccount(true)}><ShieldCheck size={14}/>{cloud.profile?.display_name??'邮箱登录'}</button>{!projection&&<button className="icon-button" aria-label="赛事帮助" title="赛事帮助" onClick={()=>setPage('rules')}><CircleHelp size={19}/></button>}{cloud.profile&&canAdmin&&<button className="button secondary small" disabled={signingOut||saving} onClick={()=>void signOut()}>{signingOut?'正在退出…':'退出登录'}</button>}<ThemeToggle/></div></header>
      <main>
        {isLobby?<EventLobby events={events} onCreate={()=>setModal('event-new')} onTrash={()=>{setModal('event-trash');void refreshEvents();}} onRefresh={()=>void refreshEvents()}/>:<>
        {error&&<div className="error-banner"><AlertTriangle size={18}/>{error}<button onClick={()=>download('弈境-原始数据.txt',new Blob([localStorage.getItem(KEY)??'']))}>下载原始数据</button><button onClick={()=>restoreRef.current?.click()}>恢复备份</button></div>}
        {canAdmin&&backupSettings(state.event).enabled&&<div className="auto-backup-status" role="status">
          自动备份已开启 · 每 {backupSettings(state.event).intervalMinutes} 分钟 · {automaticBackup.status}
          {cloud.enabled&&(' · 云端最近成功：'+(cloud.backupAt?date(cloud.backupAt):'等待后台首次备份'))}
          {automaticBackup.last&&(' · 本机最近成功：'+date(automaticBackup.last))}
        </div>}
        <div className="page-heading">
          <div>
            <div className="eyebrow"><span className="orange-line"/>{page==='overview'?'赛事总览':SPORT_NAMES[sport]}</div>
            <h1>{page==='overview'?'好棋相逢，精彩正当时。':pageTitle}</h1>
            {page==='overview'&&<p>{event.name}</p>}
          </div>
          <div className="heading-actions">
            <button className="button secondary" onClick={enterArena}><Monitor size={16}/>现场大屏<ArrowUpRight size={14}/></button>
            {canRecord&&<button className="button primary" onClick={()=>record()}><Plus size={17}/>录入成绩</button>}
          </div>
        </div>
        <div className="sport-bar"><div className="sport-tabs"><button className={sport==='gomoku'?'selected':''} aria-pressed={sport==='gomoku'} onClick={()=>setSportView('gomoku')}><CircleDot size={17}/>五子棋<span>{state.tournaments.gomoku.players.length}</span></button><button className={sport==='junqi'?'selected':''} aria-pressed={sport==='junqi'} onClick={()=>setSportView('junqi')}><Flag size={17}/>军棋<span>{state.tournaments.junqi.players.length}</span></button></div>{projection&&<div className="screen-pages"><button className={page==='bracket'?'selected':''} onClick={()=>setPage('bracket')}><GitBranch size={15}/>实时晋级</button><button className={page==='prizes'?'selected':''} onClick={()=>setPage('prizes')}><Trophy size={15}/>荣誉奖品</button></div>}<div className="sport-note">{isDemo?<span className="demo-pill"><Sparkles size={13}/> 演示数据</span>:<span className="real-pill"><ShieldCheck size={13}/> 正式赛事</span>}<span>{tournament.seeds.length?'单败淘汰制':'等待报名导入'}<span className="separator">/</span>{tournamentRules(tournament).bronzeCount===0?'冠 · 亚':'冠 · 亚 · 季'}</span></div></div>
        {isDemo&&!projection&&canAdmin&&<div className="demo-note">当前为模拟赛事，所有姓名、成绩均用于演示。正式比赛请导入报名表。<button onClick={()=>{setPreview(null);setModal('import');}}>导入真实名单 <ArrowRight size={13}/></button></div>}

        {page==='floor'&&hasSelectedEvent&&<section className="panel">{canAdmin&&cloud.enabled?<FloorPanel key={eventId} owner={cloud.profile?.id??'local'} state={state} call={cloud.call} onChanged={()=>void cloud.refresh()}/>:<FloorBoard state={state}/>}</section>}
        {page==='overview'&&<>
          <OverviewHero
            sport={sport}
            status={eventFinished ? (podium.champion ? '冠军已诞生' : '赛事已结束') : tournament.seeds.length ? '赛程已就绪' : '报名准备中'}
            time={eventTime(event)}
            venue={event.venue}
            onBracket={()=>setPage('bracket')}
          />
          <section className="stats-grid"><Stat label="参赛选手" value={tournament.players.length} unit="位" icon={<Users size={20}/>} detail={`${new Set(tournament.players.map(p=>p.college)).size} 个学院 · 以棋相聚`}/><Stat label="首轮轮空" value={tournament.seeds.length?tournament.seeds.length-tournament.players.length:0} unit="位" icon={<GitBranch size={20}/>} detail={tournament.seeds.length?`${tournament.seeds.length} 个签位 · 公平随机抽签`:'导入名单后自动计算'}/><Stat label="已完成对局" value={done} unit={`/ ${allCount}`} icon={<CheckCircle2 size={20}/>} detail={`${ready.length} 场对局已就绪`} progress={allCount?done/allCount:0}/><Stat label="本轮赛制" value={rounds.length?(rounds[Math.max(currentRound,0)]?.find(m=>!m.resolved)??rounds[Math.max(currentRound,0)][0]).bestOf===1?'BO1':'BO3':'—'} icon={<Medal size={20}/>} detail={currentRound<0&&rounds.length?'赛事已结束':rounds[Math.max(0,currentRound)]?.[0]?.label+' · '+(rounds.length&&(rounds[Math.max(currentRound,0)]?.find(m=>!m.resolved)??rounds[Math.max(currentRound,0)][0]).bestOf===1?'一局定胜负':'三局两胜')} /></section>
          <div className="overview-bottom"><section className="panel matches-panel"><div className="section-title"><div><h2>赛场进行时 <span className="live-dot"/></h2><p>{ready.length} 场可录入赛果</p></div><button className="text-button" onClick={()=>setPage('bracket')}>全部对阵 <ArrowRight size={15}/></button></div>{ready.length?<div className="upcoming-list">{ready.slice(0,3).map(m=><button className="upcoming-row" key={m.id} onClick={()=>record(m.id)}><span className="match-index">{m.id}</span><div className="upcoming-player"><b>{player(m.a.id)?.name}</b><small>{shortCollege(player(m.a.id)?.college)}</small></div><span className="versus">VS</span><div className="upcoming-player"><b>{player(m.b.id)?.name}</b><small>{shortCollege(player(m.b.id)?.college)}</small></div><span className="round-tag">{m.label}</span><ChevronRight size={17}/></button>)}</div>:<Empty icon={<Flag/>} text={eventFinished?'本项目比赛已结束，前往荣誉页查看获奖选手。':'暂无可录入的对局，请先导入报名并抽签。'}/>}</section>{canAdmin&&<section className="panel quick-panel"><div className="section-title"><div><h2>赛事准备</h2></div><span className="soft-icon"><ClipboardList size={19}/></span></div><button onClick={()=>{setPreview(null);setModal('import');}}><span className="quick-icon peach"><Upload size={19}/></span><div><b>导入报名名单</b><small>支持双工作表 .xlsx 文件</small></div><ArrowUpRight size={17}/></button><button onClick={doDraw}><span className="quick-icon green"><Shuffle size={19}/></span><div><b>随机抽签编排</b><small>智能轮空 · 自动生成晋级路径</small></div><ArrowUpRight size={17}/></button><button onClick={()=>setPage('prizes')}><span className="quick-icon yellow"><Trophy size={19}/></span><div><b>设置荣耀奖品</b><small>为获胜者准备一份特别的心意</small></div><ArrowUpRight size={17}/></button></section>}</div>
        </>}

        {page==='bracket'&&<>
          <div className="bracket-toolbar"><div><h2>通往冠军之路</h2><span className="subtle">{tournament.players.length} 位选手 · {rounds.length} 轮比赛 · {matches.filter(m=>m.bye).length} 场自动晋级</span></div><div className="toolbar-actions"><select aria-label="筛选轮次" value={activeRound} onChange={e=>setActiveRound(e.target.value==='all'?'all':Number(e.target.value))}><option value="all">全部轮次</option>{rounds.map((r,i)=><option key={i} value={i}>{r[0].label}</option>)}</select><button className="icon-button" onClick={()=>setZoom(Math.max(.5,zoom-.1))} aria-label="缩小">−</button><span className="zoom-value">{Math.round(zoom*100)}%</span><button className="icon-button" onClick={()=>setZoom(Math.min(1.3,zoom+.1))} aria-label="放大">＋</button>{!projection&&canAdmin&&<><button className="button secondary small" disabled={!recordReady(tournament)||pdfBusy||!canAdmin} title="本项目全部可进行的对局结束后，按原始记录表导出 PDF" onClick={()=>void exportPdf()}><Download size={15}/>{pdfBusy?'正在生成…':'导出记录 PDF'}</button><button className="button secondary small" onClick={exportScores}><Download size={15}/>导出记录</button><button className="button secondary small" onClick={doDraw}><Shuffle size={15}/>抽签</button></>}</div></div>
          {rounds.length?<div className="bracket-scroll"><div className="bracket-tree" style={{zoom}}>{rounds.map((round,r)=>activeRound==='all'||activeRound===r?<div className="bracket-round" key={r}><div className={`round-header ${r===currentRound?'current':''}`}><span className="round-number">ROUND {String(r+1).padStart(2,'0')}</span><h3>{round[0].label}<span>{round[0].bestOf===1?'BO1':'BO3'}</span></h3><p>{round.filter(m=>m.resolved).length} / {round.length} 场已完成 {r===currentRound&&<i/>}</p></div><div className="round-matches" style={{height:Math.max(rounds[0].length*152,340)}}>{round.map(m=><div className={`match-slot ${r<rounds.length-1&&activeRound==='all'?'connect':''}`} key={m.id}><MatchCard match={m} players={tournament.players} onClick={()=>!projection&&canRecord&&record(m.id)} readonly={projection||!canRecord}/></div>)}</div></div>:null)}{activeRound==='all'&&<div className="champion-column"><div className="round-header"><span className="round-number">THE CHAMPION</span><h3>巅峰荣耀</h3><p>每一份热爱，终有回响</p></div><div className="champion-cell" style={{height:Math.max(rounds[0].length*152,340)}}><div className={`champion-card ${podium.champion?'crowned':''}`}><span className="trophy-halo"><Trophy size={42} strokeWidth={1.3}/></span><span className="eyebrow">{SPORT_NAMES[sport]} · 冠军</span><h3>{player(podium.champion)?.name??(eventFinished?'冠军空缺':'虚位以待')}</h3><p>{podium.champion?shortCollege(player(podium.champion)?.college):(eventFinished?'本项目赛程已结束':'下一位冠军，会是谁？')}</p><span className="champion-line"/></div></div></div>}</div></div>:<section className="panel empty-bracket"><Board sport={sport}/><h2>下一场相遇，等你开启</h2><p>导入报名表后，随机分配对手、自动安排轮空。</p>{!projection&&canAdmin&&<button className="button primary" onClick={tournament.players.length?doDraw:()=>{setPreview(null);setModal('import');}}><Shuffle size={16}/>{tournament.players.length?'开始随机抽签':'导入报名表'}</button>}</section>}
          <div className="bracket-legend"><span><i className="legend-ready"/>待赛 / 进行中</span><span><i className="legend-done"/>已晋级</span><span><i className="legend-pending"/>等待上游赛果</span><p>轮空自动晋级 · 点击对局录入成绩 · 和棋不计胜局，续赛由裁判安排</p></div>
        </>}

        {page==='players'&&canAdmin&&<section className="panel players-panel"><div className="section-title"><div><h2>参赛名单 <span className="count-pill">{tournament.players.length}</span></h2><p>学号作为唯一身份标识 · 抽签后名单锁定</p></div><div className="toolbar-actions"><label className="search-input"><Search size={16}/><input placeholder="搜索姓名、学号或学院" value={search} onChange={e=>setSearch(e.target.value)}/></label><button className="button primary small" onClick={()=>{setPreview(null);setModal('import');}}><Upload size={15}/>导入报名</button></div></div><DataTable key={sport} label="参赛名单" rows={tournament.players.filter(p=>[p.name,p.studentId,p.college].some(v=>v.includes(search.trim())))} rowKey={p=>p.id} emptyText={tournament.players.length?'没有匹配的选手。':'还没有参赛选手，请导入 Excel 报名表。'} columns={[{title:'选手',cell:(p,i)=><><span className={`player-avatar color-${i%4}`}>{p.name.slice(-2)}</span><b>{p.name}</b></>},{title:'学号',className:'mono',cell:p=>p.studentId},{title:'所在学院',cell:p=>p.college},{title:'性别',cell:p=>p.gender||'—'},{title:'赛事状态',cell:p=>{const lost=matches.some(m=>m.resolved&&m.ready&&m.winner!==p.id&&(m.a.id===p.id||m.b.id===p.id));return <span className={`status-pill ${lost?'muted':podium.champion===p.id?'gold':'green'}`}>{podium.champion===p.id?'冠军':lost?'已止步':tournament.seeds.length?'参赛中':'待抽签'}</span>;}}]}/><div className="table-footer">共 {tournament.players.length} 位选手<span>系统不采集、不保存 QQ 和联系方式；报名表中的相关列会被忽略。</span></div></section>}

        {page==='prizes'&&<><div className="prizes-intro"><span className="eyebrow">THE HALL OF HONOR</span><h2>为热爱，加冕。</h2><p>冠军 1 名 · 亚军 1 名 · {tournamentRules(tournament).bronzeCount===0?'不设季军':tournamentRules(tournament).bronzeCount===1?'季军 1 名（争夺赛）':'并列季军 2 名'}</p></div><div className="prize-grid">{state.prizes[sport].map((prize,i)=>i===2&&tournamentRules(tournament).bronzeCount===0?null:<PrizeCard key={`${sport}-${i}`} prize={prize} index={i} bronzeCount={tournamentRules(tournament).bronzeCount} readonly={!canAdmin} onEditingChange={editing=>setPrizeEditing(old=>({...old,[sport+':'+i]:editing}))} names={(i===0?[podium.champion]:i===1?[podium.runnerUp]:podium.bronze).filter(Boolean).map(id=>player(id)?.name??'')} onSave={async p=>{const prizes=[...state.prizes[sport]];prizes[i]=p;return commit({...state,prizes:{...state.prizes,[sport]:prizes}},`${prize.rank}奖品设置已更新`);}} onError={flash}/>)}</div><div className="info-note"><ShieldCheck size={18}/>{tournamentRules(tournament).bronzeCount===1?'季军由季军争夺赛胜方获得。':tournamentRules(tournament).bronzeCount===2?'季军由半决赛负方并列获得。':'本项目不设季军。'}不足 4 人时不补造获奖者。弃权或取消资格者不自动授予亚军、季军，请由组委会另行评定。</div>{canAdmin&&<PrizeReceiptPanel state={state} sport={sport} editing={Object.entries(prizeEditing).some(([key,value])=>key.startsWith(sport+':')&&value)}/>}</>}

        {page==='rules'&&<Rules onConfigure={canAdmin?()=>setModal('rules-config'):undefined} tournament={tournament} onMode={mode=>{if(canAdmin)void updateTournament({...tournament,mode},`军棋规则已设为${mode==='flip'?'翻棋':'布局'}`);}}/>}
        {page==='history'&&cloud.enabled&&canAdmin&&<CloudAudit call={cloud.call} revision={state.revision}/>}
        {page==='history'&&canAdmin&&!cloud.enabled&&<section className="panel"><div className="section-title"><div><h2>操作记录</h2><p>保留最近 200 条关键操作 · 建议每轮结束后下载备份</p></div><button className="button secondary" onClick={backup}><ArrowDownToLine size={16}/>下载备份</button></div>{state.audit.length?state.audit.map(a=><div className="audit-row" key={a.id}><span className="audit-dot"/><div><b>{a.message}</b><small>{SPORT_NAMES[a.sport]} · {date(a.time)}</small></div><Check size={16}/></div>):<Empty icon={<History/>} text="暂无操作记录。演示数据生成不会计入正式记录。"/>}</section>}
        <footer className="footer"><span className="footer-logo">弈境 <i>QI ARENA</i></span><span>以棋会友 · 携手同行</span><span>{event.colleges.join(' / ')}</span></footer>
        </>}
      </main>
    </div>
    <input type="file" accept=".xlsx" hidden ref={uploadRef} onChange={e=>onImport(e.target.files?.[0])}/><input type="file" accept=".json" hidden ref={restoreRef} onChange={e=>restore(e.target.files?.[0])}/>
    {modal==='import'&&canAdmin&&<Modal title="导入参赛报名表" subtitle="一次导入，自动识别五子棋与军棋两个项目。" close={()=>setModal(null)}><div className="upload-area" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();onImport(e.dataTransfer.files[0]);}}><span className="upload-icon"><Upload size={28}/></span><h3>{busy?'正在检查报名表…':'拖入 Excel，开启新的赛场'}</h3><p>支持 .xlsx · 最大 10 MB · 需要两个工作表</p><button className="button primary" disabled={busy} onClick={()=>uploadRef.current?.click()}>选择报名文件 <Plus size={16}/></button></div><div className="import-format"><b>工作表名称</b><p>五子棋、军棋（“军旗”也可识别）</p><b>支持字段</b><p>姓名、学号、学院、性别。姓名与学号必填；学号建议设为文本。QQ 和联系方式列会被忽略，不采集、不保存。</p></div>{preview&&<><h3 className="preview-title">导入预检 <span>{preview.fileName}</span></h3><div className="import-counts"><div>五子棋 <b>{preview.players.gomoku.length} <small>人</small></b></div><div>军棋 <b>{preview.players.junqi.length} <small>人</small></b></div></div>{preview.issues.map((v,i)=><p className="validation-error" key={i}><AlertTriangle size={15}/>{v}</p>)}{preview.warnings.map((v,i)=><p className="validation-warning" key={i}>{v}</p>)}<button className="button primary full" disabled={!!preview.issues.length||busy} onClick={applyImport}>确认名单并导入 <ArrowRight size={16}/></button></>}</Modal>}
    {modal==='decision'&&canAdmin&&selected&&matches.find(m=>m.id===selected)&&<Modal wide title="管理员赛果裁定" subtitle="选择获胜选手，更新晋级路径并保留完整修改记录。" close={()=>setModal(null)}><QuickDecision key={`${sport}-${selected}`} t={tournament} match={matches.find(m=>m.id===selected)!} saving={saving} actor={tournament.results[selected]?.referee||(cloud.profile?.role==='superadmin'||!cloud.enabled?'超级管理员':cloud.profile?.display_name??'管理员')} onNormal={()=>setModal('record')} onSave={r=>saveResult(selected,r)}/></Modal>}
    {modal==='record'&&canRecord&&<Modal wide title="记录每一场精彩" subtitle={`${SPORT_NAMES[sport]} · 保存后自动返回实时晋级图`} close={()=>setModal(null)}>{selected&&matches.find(m=>m.id===selected)?<ScoreForm defaultReferee={cloud.profile?.role==='superadmin'?'超级管理员':cloud.profile?.display_name} saving={saving} key={`${sport}-${selected}`} match={matches.find(m=>m.id===selected)!} players={tournament.players} onBack={()=>setSelected(null)} onSave={r=>saveResult(selected,r)}/>:<><label className="search-input record-search"><Search size={18}/><input autoFocus placeholder="输入选手姓名或完整学号，查找对局" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="record-list">{matches.filter(m=>m.ready&&(cloud.profile?.role!=='referee'||mayScoreTable(state,cloud.profile.id,sport,m.id))&&(!search.trim()||[player(m.a.id),player(m.b.id)].some(p=>p&&(p.name.includes(search.trim())||p.studentId.includes(search.trim()))))).sort((a,b)=>Number(a.resolved)-Number(b.resolved)).map(m=><button key={m.id} onClick={()=>chooseMatch(m.id)}><div><span className="mono">{m.id}</span><span>{m.label} · {m.bestOf===1?'一局定胜负':'三局两胜'}</span></div><strong>{player(m.a.id)?.name}<small> VS </small>{player(m.b.id)?.name}</strong><p>{player(m.a.id)?.studentId} / {player(m.b.id)?.studentId}</p><span className={`status-pill ${m.resolved?'muted':'green'}`}>{m.resolved?'已结束 · 修改':m.result?'进行中':'待录入'}</span><ChevronRight size={18}/></button>)}</div>{!matches.some(m=>m.ready)&&<Empty icon={<ClipboardList/>} text="暂无已确定双方的比赛，请先导入并随机抽签。"/>}</>}</Modal>}
    {modal==='rules-config'&&canAdmin&&<Modal wide title={SPORT_NAMES[sport]+' · 赛制与奖项'} subtitle="每个项目单独配置；成绩录入后保护已经执行的赛制" close={()=>setModal(null)}><RulesEditor t={tournament} saving={saving} onSave={async t=>{const ok=await updateTournament(t,'已更新赛制与奖项');if(ok)setModal(null);return ok;}}/></Modal>}
    {(modal==='event-new'||modal==='event-edit')&&canAdmin&&<Modal full={modal==='event-new'} title={modal==='event-new'?'创建竞赛工作室':'编辑竞赛信息'} subtitle={modal==='event-new'?'赛事信息、赛制、棋盘裁判，分步完成后统一发布':'设置比赛基本信息，保存后同步到各设备'} close={()=>setModal(null)}><EventForm draftOwner={cloud.profile?.id??'local'} call={cloud.enabled?cloud.call:undefined} members={refereeOptions} initial={event} creating={modal==='event-new'} saving={saving} onSave={async (value,rules,schedule,password)=>{const known=cloud.enabled?await refreshEvents():[{id:eventId,name:event.name}];assertUniqueEventName(value.name,known,modal==='event-edit'?eventId:undefined);if(modal==='event-edit'){if(await commit({...stateRef.current,event:value},'已更新竞赛信息：'+value.name))setModal(null);}else{const next=emptyState();next.event=value;next.schedule=schedule;next.tournaments.gomoku.rules=rules.gomoku;next.tournaments.junqi.rules=rules.junqi;setConfirm({title:'确认创建新竞赛',body:cloud.enabled?'将独立创建“'+value.name+'”，保留现有竞赛的全部名单、成绩、奖品和记录。创建后进入新竞赛。':'本地模式将替换当前竞赛，请先下载当前赛事备份。',label:'确认创建竞赛',action:async()=>{if(cloud.enabled){setSaving(true);try{const data=await cloud.call('create-event',{state:next,password});clearCreationDraft(cloud.profile?.id??'local',localStorage);location.assign(eventUrl(data.eventId));}catch(err){flash((err as Error).message);}finally{setSaving(false);}return;}if(await commit(next,'已创建竞赛：'+value.name)){clearCreationDraft(cloud.profile?.id??'local',localStorage);queue.current=new AnnouncementQueue<Announcement>();setAnnouncement(null);setModal(null);setPage('overview');}}});}}}/>{modal==='event-edit'&&<button className="text-button" onClick={backup}><Download size={15}/>先下载当前赛事备份</button>}</Modal>}
    {modal==='settings'&&canAdmin&&<Modal title="赛事设置与数据备份" subtitle={cloud.enabled?'数据保存在云端。建议每轮结束后下载备份。':'数据保存在当前浏览器。建议每轮结束后下载备份。'} close={()=>setModal(null)}><AutoBackupPanel state={state} cloud={cloud.enabled} call={cloud.call} eventId={eventId}
      onSave={async autoBackup=>commit({...stateRef.current,event:{...(stateRef.current.event??defaultEvent()),autoBackup}},'已更新自动备份设置')}
      onDownload={(snapshot,time)=>download('弈境-自动备份-'+time.replace(/[:.]/g,'-')+'.json',new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}))}/>
      <div className="demo-size-picker"><span>竞赛演示 · 每项目人数</span>{DEMO_SIZES.map(n=><button key={n} onClick={()=>loadCompetitionDemo(n)}>{n}<small> × 2</small></button>)}</div><div className="settings-options">{cloud.enabled&&<><button disabled={cloud.unavailable} onClick={()=>{setDeleteTarget({name:event.name,revision:stateRef.current.revision});setModal(null);}}><X/><div><b>删除当前竞赛</b><p>移出公开展示，保留数据并支持恢复</p></div><ArrowUpRight/></button><button onClick={()=>{setModal('event-trash');void refreshEvents().catch(err=>flash((err as Error).message));}}><RotateCcw/><div><b>已删除竞赛</b><p>查看与恢复已删除的活动</p></div><ArrowUpRight/></button></>}<button onClick={()=>setModal('rules-config')}><Trophy/><div><b>赛制与奖项</b><p>{SPORT_NAMES[sport]} · 季军人数、各轮赛制、单场覆盖</p></div><ArrowUpRight/></button><button onClick={()=>setModal('event-edit')}><Settings2/><div><b>编辑竞赛信息</b><p>比赛名称、举办学院、时间和地点</p></div><ArrowUpRight/></button><button onClick={backup}><Download/><div><b>下载完整备份</b><p>包括两项目名单、赛程、成绩、奖品图片与操作记录</p></div><ArrowUpRight/></button><button onClick={()=>restoreRef.current?.click()}><Upload/><div><b>恢复 JSON 备份</b><p>结构校验通过后，由你确认替换当前赛事</p></div><ArrowUpRight/></button><button onClick={()=>setModal('event-new')}><Plus/><div><b>添加竞赛</b><p>设置举办学院、名称、时间和地点，开启空白赛事</p></div><ArrowUpRight/></button><button onClick={()=>setConfirm({title:'重置为演示赛事',body:'当前两项目的名单和成绩将被演示数据替换，奖品恢复默认。',label:'载入演示',action:()=>{commit({...demoState(),event},'已载入演示数据');setModal(null);setPage('overview');}})}><Sparkles/><div><b>载入演示数据</b><p>16 人五子棋与 7 人军棋；上方可选最大 256 × 2 人</p></div><ArrowUpRight/></button></div><div className="info-note"><Monitor size={22}/>{cloud.enabled?'大屏、电脑与手机共用云端赛事。裁判提交后实时更新，断网时不能提交；建议每轮下载完整备份。':'本地演示的大屏与控制台须使用同一设备、同一浏览器配置。跨设备联网同步需要配置 Supabase。关闭页面后本地数据仍保留；清除浏览器数据会丢失本地记录。'}</div></Modal>}
    {deleteTarget&&canAdmin&&<Modal title="删除竞赛" subtitle="仅影响当前选中的竞赛，其他竞赛保持可用" close={()=>setDeleteTarget(null)}><EventDeleteForm name={deleteTarget.name} saving={saving} onDelete={async()=>{setSaving(true);try{await cloud.call('delete-event',{expectedRevision:deleteTarget.revision,confirmName:deleteTarget.name});const remaining=await refreshEvents();location.assign(eventUrl(remaining[0]?.id??eventId));}finally{setSaving(false);}}}/><button className="text-button" onClick={backup}><Download size={15}/>先下载当前赛事备份</button></Modal>}
    {modal==='event-trash'&&canAdmin&&<Modal title="已删除竞赛" subtitle="恢复后重新进入竞赛列表；如有同名活动，请先为现有活动改名" close={()=>setModal(null)}>{deletedEvents.length?deletedEvents.map(item=><div className="audit-row" key={item.id}><div><b>{item.name}</b><small>{item.startsAt.replace('T',' ')}</small></div><button className="button secondary small" disabled={saving} onClick={async()=>{setSaving(true);try{await cloud.call('restore-event',{eventId:item.id,expectedRevision:item.revision,confirmName:item.name});location.assign(eventUrl(item.id));}catch(err){flash((err as Error).message);void refreshEvents();}finally{setSaving(false);}}}>恢复竞赛</button></div>):<p>暂无已删除竞赛。</p>}</Modal>}
    {confirm&&<Modal title={confirm.title} subtitle="请核对这次操作的影响范围。" close={()=>setConfirm(null)} compact><p className="confirm-body">{confirm.body}</p><div className="modal-actions"><button className="button secondary" onClick={()=>setConfirm(null)}>取消</button><button className="button primary" onClick={()=>{const a=confirm.action;setConfirm(null);a();}}>{confirm.label??'确认操作'} <ArrowRight size={15}/></button></div></Modal>}
    {notice&&<div className="toast" role="status"><CheckCircle2 size={18}/>{notice}<button onClick={()=>setNotice('')} aria-label="关闭提示"><X size={15}/></button></div>}
    {celebrate&&<div className="confetti" aria-hidden="true">{Array.from({length:48},(_,i)=><i key={i} style={{left:`${(i*37)%100}%`,animationDelay:`${(i%8)*.1}s`,background:['#ec784c','#e5bd64','#4c7967','#f0c6ac'][i%4],transform:`rotate(${i*23}deg)`}}/>)}</div>}
    {account&&<Modal title="账号与权限中心" subtitle="管理员统一分配账号 · 手机实时录分" close={closeAccount}><AccountPanel onWorkState={(busy,unsaved)=>{accountWork.current={busy,unsaved};}} profile={cloud.profile} call={cloud.call} onChanged={()=>void cloud.refresh()}/></Modal>}
    {announcement&&queueEnabled&&(projection||!canAdmin)&&<ResultBroadcast key={announcement.key} event={announcement} speakEnabled={projection&&canAdmin} onConsole={canAdmin&&hasSelectedEvent?()=>setBroadcastConsole(true):undefined} onClose={closeAnnouncement}/>}
    {broadcastConsole&&canAdmin&&hasSelectedEvent&&<BroadcastConsole onManualMode={manualBroadcastMode} state={state} call={cloud.call} onBack={()=>setBroadcastConsole(false)} projection={projection} onToggleCallQueue={toggleCallQueue} queueEnabled={queueEnabled} onToggleQueue={toggleQueue} callQueueEnabled={callQueueEnabled&&canAdmin} queueSince={queueSince}/>}
    {saving&&<div className="saving-indicator" role="status">正在提交云端，请稍候…</div>}
  </div>;
}

function Stat({label,value,unit,icon,detail,progress}:{label:string;value:string|number;unit?:string;icon:ReactNode;detail:string;progress?:number}) { return <div className="stat"><div className="stat-top"><span>{label}</span><span>{icon}</span></div><div className="stat-value">{value}<small>{unit}</small></div><div className="stat-detail">{progress!==undefined&&<span className="progress-track"><i style={{width:`${progress*100}%`}}/></span>}{detail.includes('undefined')?'等待赛程生成':detail}</div></div>; }
function Empty({icon,text}:{icon:ReactNode;text:string}) { return <div className="empty">{icon}<p>{text}</p></div>; }
function Modal({title,subtitle,close,children,wide=false,compact=false,full=false}:{title:string;subtitle:string;close:()=>void;children:ReactNode;wide?:boolean;compact?:boolean;full?:boolean}) {
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{const overflow=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=overflow;};},[]);
  useEffect(()=>{const old=document.activeElement as HTMLElement|null;ref.current?.focus();const handler=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!full&&!(e.target instanceof Element&&e.target.closest('.referee-picker-backdrop,.report-preview-overlay'))){e.stopPropagation();close();}if(e.key==='Tab'){const items=ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea,[tabindex="0"]');if(!items?.length)return;const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};ref.current?.addEventListener('keydown',handler);const el=ref.current;return()=>{el?.removeEventListener('keydown',handler);old?.focus();};},[]);
  return <div className={'modal-overlay '+(full?'workspace-overlay':'')} onMouseDown={e=>{if(!full&&e.target===e.currentTarget)close();}}><div className={`modal ${full?'full-workspace':''} ${wide?'wide':''} ${compact?'compact':''}`} ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}><div className="modal-heading"><div><span className="eyebrow">QI ARENA · WORKSPACE</span><h2>{title}</h2><p>{subtitle}</p></div><button className="icon-button" onClick={close} aria-label="关闭弹窗"><X size={20}/></button></div><div className="modal-content">{children}</div></div></div>;
}
function MatchCard({match:m,players,onClick,readonly}:{match:Match;players:Player[];onClick:()=>void;readonly:boolean}) {
  const p=(id:string|null)=>players.find(p=>p.id===id);
  return <button className={`match-card ${m.ready&&!m.resolved?'ready':''} ${m.resolved?'resolved':''} ${!m.a.settled||!m.b.settled?'pending':''}`} onClick={onClick} disabled={readonly||!m.ready} aria-label={`${m.id} ${p(m.a.id)?.name??'待定'} 对 ${p(m.b.id)?.name??'待定'}`}><div className="match-top"><span>{m.id}</span><span className={m.ready&&!m.resolved?'match-ready':''}>{m.bye?'轮空晋级':m.result?.kind==='double'?'双方取消资格':m.resolved?'已结束':m.ready?m.result?'进行中':'待赛':'等待晋级'}{m.ready&&!m.resolved&&<i/>}</span></div>{(['a','b'] as const).map((side,i)=>{const slot=m[side],winner=m.resolved&&m.winner===slot.id&&!!slot.id;return <div className={`match-player ${winner?'winner':''}`} key={side}><span className={`seed-dot ${i?'white':'black'}`}/><span className="match-name">{p(slot.id)?.name??(slot.settled?'轮空':`${slot.source} 胜者`)}<small>{p(slot.id)?shortCollege(p(slot.id)?.college):''}</small></span>{winner?<span className="win-check"><Check size={13}/></span>:null}<b>{m.result?.kind==='played'?m.score[i]:m.result?.kind==='forfeit'?m.winner===slot.id?'胜':'弃':'—'}</b></div>;})}</button>;
}
