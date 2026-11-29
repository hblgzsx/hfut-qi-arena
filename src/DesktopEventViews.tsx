import {ArrowUpRight,CalendarDays,CheckCircle2,ChevronRight,CircleDot,ClipboardList,Flag,GitBranch,LayoutDashboard,MapPin,Medal,Monitor,Plus,Radio,ShieldCheck,Shuffle,Trophy,Users,Wifi} from 'lucide-react';
import {OverviewHero} from './OverviewHero';
import {buildBracket,SPORT_NAMES} from './engine';
import type {Sport,State} from './engine';
import {defaultEvent,eventTime} from './event-settings';
import {occupied} from './scheduling';

export const eventNavigation = [
  {id:'总览',label:'赛事总览',icon:LayoutDashboard},
  {id:'现场',label:'现场调度',icon:Monitor},
  {id:'候场',label:'检录与候场',icon:ClipboardList},
  {id:'对阵',label:'晋级对阵',icon:GitBranch},
  {id:'选手',label:'参赛选手',icon:Users},
  {id:'奖品',label:'荣誉与奖品',icon:Trophy},
  {id:'规则',label:'竞赛规则',icon:ShieldCheck},
] as const;

export function ArenaBrand({onHome}:{onHome?:()=>void}){
  const content=<><span className="brand-mark"><span/><span/><span/><span/></span>
    <div><strong>弈境<span> QI ARENA</span></strong><small>棋类赛事工作台</small></div></>;
  return onHome?<button type="button" className="brand desktop-brand" aria-label="弈境首页" onClick={onHome}>{content}</button>:<div className="brand desktop-brand">{content}</div>;
}

export function DesktopLobby({events,isAdmin,onSelect,onCreate,onRefresh}:{events:{id:string;event?:{name:string;startsAt:string;venue:string}}[];isAdmin:boolean;onSelect:(id:string)=>void;onCreate:()=>void;onRefresh:()=>void}){
  return <section className="event-lobby desktop-lobby">
    <div className="lobby-heading"><div><h1>{isAdmin?'赛事中心':'裁判工作台'}</h1>
      <p>{isAdmin?'选择一场竞赛，进入赛事总览。':'选择赛事，查看你负责的棋盘。'}</p></div>
      {isAdmin&&<button className="button primary" onClick={onCreate}><Plus size={18}/>新建 / 导入赛事</button>}
    </div>
    <div className="lobby-tools"><span>共 {events.length} 场赛事</span><button className="text-button" onClick={onRefresh}>刷新赛事列表</button></div>
    <div className="lobby-grid">{events.map(({id,event})=><button type="button" className="event-entry" key={id} onClick={()=>onSelect(id)}>
      <span className="event-entry-mark"><Trophy size={23}/></span><h2>{event?.name??id}</h2>
      {event?.startsAt&&<p><CalendarDays size={15}/>{event.startsAt.replace('T',' ')}</p>}
      {event?.venue&&<p><MapPin size={15}/>{event.venue}</p>}
      <span className="event-entry-action">进入赛事工作台 <ArrowUpRight size={17}/></span>
    </button>)}</div>
    {!events.length&&<div className="panel desktop-empty"><Trophy size={24}/><p>{isAdmin?'创建赛事后，导入报名名单并分配裁判。':'当前账号尚未分配赛事。'}</p></div>}
  </section>;
}

export function SportTabs({state,sport,onChange}:{state:State;sport:Sport;onChange:(sport:Sport)=>void}){
  return <div className="sport-bar"><div className="sport-tabs">{(['gomoku','junqi'] as const).map(sp=>{
    const Icon=sp==='gomoku'?CircleDot:Flag;
    return <button key={sp} className={sport===sp?'selected':''} aria-pressed={sport===sp} onClick={()=>onChange(sp)}><Icon size={17}/>{SPORT_NAMES[sp]}<span>{state.tournaments[sp].players.length}</span></button>;
  })}</div></div>;
}

export function DesktopOverview({state,sport,onTab,onScreen,onScore,onDraw,onImport}:{state:State;sport:Sport;onTab:(tab:string)=>void;onScreen:()=>void;onScore:(sport:Sport,match:string)=>void;onDraw:()=>void;onImport:()=>void}){
  const event=state.event??defaultEvent(), tournament=state.tournaments[sport],rounds=buildBracket(tournament);
  const matches=rounds.flat(),finished=matches.filter(m=>m.resolved&&!m.bye).length;
  const live=state.schedule?.assignments.filter(a=>a.sport===sport&&occupied(a))??[];
  const available=matches.filter(m=>m.ready&&!m.resolved).length;
  const current=matches.find(m=>!m.resolved), player=(id:string)=>tournament.players.find(p=>p.id===id)?.name;
  const stats=[
    {label:'参赛选手',number:tournament.players.length,unit:'位',hint:tournament.seeds.length?tournament.seeds.length+' 个签位':'等待抽签',icon:Users},
    {label:'首轮轮空',number:rounds[0]?.filter(m=>m.bye).length??0,unit:'位',hint:rounds.length+' 轮比赛',icon:GitBranch},
    {label:'已完成对局',number:finished,unit:'场',hint:available+' 场已确定双方',icon:CheckCircle2},
    {label:'当前赛制',number:current?'BO'+current.bestOf:'—',unit:'',hint:current?.label??(rounds.length?'比赛结束':'等待赛程'),icon:Medal},
  ];
  return <>
    <OverviewHero sport={sport} status={current?'赛程已就绪':rounds.length?'赛事已结束':'报名准备中'} time={eventTime(event)} venue={event.venue} onBracket={()=>onTab('对阵')}/>
    <section className="stats-grid">{stats.map(({label,number,unit,hint,icon:Icon})=><div className="stat" key={label}><div className="stat-top"><span>{label}</span><span><Icon size={19}/></span></div><div className="stat-value">{number}<small>{unit}</small></div><div className="stat-detail">{hint}</div></div>)}</section>
    <div className="overview-bottom">
      <section className="panel matches-panel"><div className="section-title"><div><h2>赛场进行时</h2><p>{live.length} 张棋盘已安排</p></div><button className="text-button" onClick={()=>onTab('现场')}>查看全部棋盘<ChevronRight size={15}/></button></div>
        {live.length?<div className="upcoming-list">{live.slice(0,3).map(a=><button className="upcoming-row" key={a.id} onClick={()=>a.status==='playing'?onScore(a.sport,a.match):onTab('现场')}><span className="match-index">{a.table} 号桌</span><div className="upcoming-player"><b>{player(a.players[0])}</b></div><span className="versus">VS</span><div className="upcoming-player"><b>{player(a.players[1])}</b></div><span className="round-tag">{a.status==='playing'?'进行中':'等待到桌'}</span><ChevronRight size={17}/></button>)}</div>:<div className="desktop-empty"><Flag size={20}/><p>当前没有占用棋盘。</p></div>}
      </section>
      <section className="panel quick-panel"><div className="section-title"><h2>赛事操作</h2></div>
        <button onClick={onScreen}><span className="quick-icon green"><Monitor size={19}/></span><div><b>打开现场大屏</b><small>棋盘、竞赛总榜与晋级树</small></div><ArrowUpRight size={16}/></button>
        <button onClick={tournament.seeds.length?onDraw:onImport}><span className="quick-icon peach"><Shuffle size={19}/></span><div><b>{tournament.seeds.length?'回放随机抽签':'导入报名名单'}</b><small>{tournament.seeds.length?'逐一揭晓原签位':'五子棋与军棋双工作表'}</small></div><ArrowUpRight size={16}/></button>
        <button onClick={()=>onTab('资料与应急')}><span className="quick-icon yellow"><ClipboardList size={19}/></span><div><b>打印与备份</b><small>首轮顺序、赛果和应急资料</small></div><ArrowUpRight size={16}/></button>
      </section>
    </div>
  </>;
}
