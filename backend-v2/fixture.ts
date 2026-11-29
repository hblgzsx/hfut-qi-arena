import {emptyState,emptyTournament} from '../src/engine.ts';
import {defaultEvent} from '../src/event-settings.ts';
import {prepareDraw,emptySchedule,tableKey} from '../src/scheduling.ts';
import {allocate,defaultRuntime} from '../src/runtime-v2.ts';
export function fixture(n=64){let s=emptyState();s.event={...defaultEvent(),restMinutes:0};s.schedule=emptySchedule();for(const sport of ['gomoku','junqi'] as const){s.tournaments[sport]={...emptyTournament(sport),players:Array.from({length:n},(_,i)=>({id:sport+i,name:sport+'同学'+i,studentId:sport+'-'+i,college:'测试学院',gender:'',phone:'',qq:''}))};s=prepareDraw(s,sport,[],[],'v2-'+sport);for(let i=1;i<=s.schedule!.counts[sport];i++)s.schedule!.bindings['r-'+sport+i]=[tableKey(sport,i)];}s.schedule!.running=true;return allocate(s,defaultRuntime(),1000);}
